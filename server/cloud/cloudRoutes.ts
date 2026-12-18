import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { getCustomerSessionUser, getSessionUser } from '../auth.js';
import { db, id, touchUserLastSeen, nowIso } from '../db.js';
import {
  createCloudInstance, createCloudBilling, getCloudInstance, getUserCloudInstances,
  updateInstanceStatus, updateInstanceModel, softDeleteInstance, logEvent, getInstanceEvents, getCloudBilling,
} from './cloudDb.js';
import {
  agentCreateInstance, agentStartInstance, agentStopInstance,
  agentRestartInstance, agentDeleteInstance, agentGetInstance, agentGetLogs, agentHealth,
  agentSetInstanceModel, agentSyncInstanceConfig,
} from './agentClient.js';
import { CLOUD_PLANS, type CloudPlanKey } from '../../shared/cloud.js';

const TOKENATION_API_URL = process.env.TOKENATION_API_URL || 'https://tokenation.biz.id/v1';

function hashApiKey(secret: string) {
  return createHash('sha256').update(secret).digest('hex');
}

/**
 * New API keys store only a SHA-256 hash, so older plaintext secrets may be
 * missing. Reuse a stored secret when it exists; otherwise mint a fresh key
 * for the agent and return its raw secret once for container env injection.
 */
function resolveDeployApiKey(userId: string): string {
  const legacy = db
    .prepare("SELECT secret FROM api_keys WHERE user_id = ? AND status = 'active' AND name != '__playground' AND secret IS NOT NULL AND secret != '' ORDER BY created_at DESC LIMIT 1")
    .get(userId) as { secret?: string } | undefined;
  if (legacy?.secret) return legacy.secret;

  const secret = `sk-${randomBytes(32).toString('hex')}`;
  const secretHash = hashApiKey(secret);
  const prefix = `${secret.slice(0, 8)}…${secret.slice(-4)}`;
  const createdAt = nowIso();
  db.prepare(
    `INSERT INTO api_keys
      (id, user_id, name, prefix, secret_hash, secret, spend_limit_tokens, spent_tokens, status, created_at, last_used_at)
     VALUES (?, ?, ?, ?, ?, NULL, NULL, 0, 'active', ?, NULL)`,
  ).run(id('key'), userId, 'Hermes Agent', prefix, secretHash, createdAt);
  return secret;
}

function activeCloudModels(limit = 24): string[] {
  const rows = db
    .prepare(
      `SELECT id FROM model_catalog
       WHERE status = 'active'
       ORDER BY COALESCE(sort_order, 0) ASC, name ASC
       LIMIT ?`,
    )
    .all(limit) as Array<{ id: string }>;
  const ids = rows.map((row) => row.id);
  return ids.length ? ids : ['free/glm-5.3-flash', 'gpt-5.6-terra'];
}

function requireCustomer(request: any, reply: any) {
  const user = getCustomerSessionUser(request);
  if (!user) {
    reply.code(401).send({ error: 'Unauthorized' });
    return null;
  }
  touchUserLastSeen(user.id);
  return user;
}

export async function registerCloudRoutes(app: FastifyInstance) {

  app.get('/api/user/cloud/health', async (request, reply) => {
    const user = requireCustomer(request, reply);
    if (!user) return;
    const agentOk = await agentHealth();
    reply.send({ agent: agentOk });
  });

  app.get('/api/user/cloud/instances', async (request, reply) => {
    const user = requireCustomer(request, reply);
    if (!user) return;
    const instances = getUserCloudInstances(user.id);
    const models = activeCloudModels();
    for (const instance of instances) {
      if (instance.status === 'error') continue;
      agentSyncInstanceConfig(instance.id, { model: instance.model || models[0], models }).catch(() => {});
    }
    reply.send({ instances });
  });

  app.post('/api/user/cloud/instances', async (request, reply) => {
    const user = requireCustomer(request, reply);
    if (!user) return;

    const body = request.body as any;
    const plan = (body?.plan || 'starter') as CloudPlanKey;
    const telegramBotToken = body?.telegram_bot_token || '';
    const telegramUserId = body?.telegram_user_id || '';

    if (!CLOUD_PLANS[plan]) {
      reply.code(400).send({ error: 'Invalid plan' });
      return;
    }

    const existing = getUserCloudInstances(user.id);
    if (existing.length >= 1) {
      reply.code(400).send({ error: 'Beta limited to 1 instance per user' });
      return;
    }

    const hasActiveKey = db.prepare("SELECT 1 FROM api_keys WHERE user_id = ? AND status = 'active' AND name != '__playground' LIMIT 1").get(user.id);
    if (!hasActiveKey) {
      reply.code(400).send({ error: 'Create an API key first before deploying a cloud instance' });
      return;
    }
    const userApiKey = resolveDeployApiKey(user.id);

    const models = activeCloudModels();
    const requestedModel = typeof body?.model === 'string' ? body.model.trim() : '';
    if (requestedModel && !models.includes(requestedModel)) {
      reply.code(400).send({ error: 'Invalid model' });
      return;
    }
    const model = requestedModel || models[0];

    const instance = createCloudInstance(user.id, plan, telegramBotToken, telegramUserId, model);
    createCloudBilling(instance.id, CLOUD_PLANS[plan].priceIdr);

    try {
      await agentCreateInstance(instance.id, {
        telegramBotToken,
        telegramUserId,
        plan,
        apiBaseUrl: TOKENATION_API_URL,
        apiKey: userApiKey,
        model,
        models,
      });
      updateInstanceStatus(instance.id, 'running');
      logEvent(instance.id, 'deployed', `Hermes agent container started with model ${model}`);
    } catch (err: any) {
      updateInstanceStatus(instance.id, 'error', err.message);
      logEvent(instance.id, 'deploy_failed', err.message);
    }

    const updated = getCloudInstance(instance.id);
    reply.code(201).send({ instance: updated });
  });

  app.get('/api/user/cloud/instances/:id', async (request, reply) => {
    const user = requireCustomer(request, reply);
    if (!user) return;
    const { id: instanceId } = request.params as any;
    const instance = getCloudInstance(instanceId);
    if (!instance || instance.user_id !== user.id) {
      reply.code(404).send({ error: 'Not found' });
      return;
    }
    const billing = getCloudBilling(instanceId);
    const events = getInstanceEvents(instanceId);
    reply.send({ instance, billing, events });
  });

  app.post('/api/user/cloud/instances/:id/model', async (request, reply) => {
    const user = requireCustomer(request, reply);
    if (!user) return;
    const { id: instanceId } = request.params as any;
    const instance = getCloudInstance(instanceId);
    if (!instance || instance.user_id !== user.id) {
      reply.code(404).send({ error: 'Not found' });
      return;
    }
    const body = request.body as any;
    const model = typeof body?.model === 'string' ? body.model.trim() : '';
    const models = activeCloudModels();
    if (!model || !models.includes(model)) {
      reply.code(400).send({ error: 'Invalid model' });
      return;
    }
    try {
      await agentSetInstanceModel(instanceId, { model, models });
      updateInstanceModel(instanceId, model);
      logEvent(instanceId, 'model_changed', `Model changed to ${model}`);
      reply.send({ instance: getCloudInstance(instanceId) });
    } catch (err: any) {
      reply.code(502).send({ error: err.message });
    }
  });

  app.post('/api/user/cloud/instances/:id/start', async (request, reply) => {
    const user = requireCustomer(request, reply);
    if (!user) return;
    const { id: instanceId } = request.params as any;
    const instance = getCloudInstance(instanceId);
    if (!instance || instance.user_id !== user.id) return reply.code(404).send({ error: 'Not found' });

    try {
      await agentStartInstance(instanceId);
      updateInstanceStatus(instanceId, 'running');
      logEvent(instanceId, 'started', 'Instance started by user');
      reply.send({ instance: getCloudInstance(instanceId) });
    } catch (err: any) {
      updateInstanceStatus(instanceId, 'error', err.message);
      reply.code(502).send({ error: err.message });
    }
  });

  app.post('/api/user/cloud/instances/:id/stop', async (request, reply) => {
    const user = requireCustomer(request, reply);
    if (!user) return;
    const { id: instanceId } = request.params as any;
    const instance = getCloudInstance(instanceId);
    if (!instance || instance.user_id !== user.id) return reply.code(404).send({ error: 'Not found' });

    try {
      await agentStopInstance(instanceId);
      updateInstanceStatus(instanceId, 'stopped');
      logEvent(instanceId, 'stopped', 'Instance stopped by user');
      reply.send({ instance: getCloudInstance(instanceId) });
    } catch (err: any) {
      reply.code(502).send({ error: err.message });
    }
  });

  app.post('/api/user/cloud/instances/:id/restart', async (request, reply) => {
    const user = requireCustomer(request, reply);
    if (!user) return;
    const { id: instanceId } = request.params as any;
    const instance = getCloudInstance(instanceId);
    if (!instance || instance.user_id !== user.id) return reply.code(404).send({ error: 'Not found' });

    try {
      await agentRestartInstance(instanceId);
      updateInstanceStatus(instanceId, 'running');
      logEvent(instanceId, 'restarted', 'Instance restarted by user');
      reply.send({ instance: getCloudInstance(instanceId) });
    } catch (err: any) {
      reply.code(502).send({ error: err.message });
    }
  });

  app.delete('/api/user/cloud/instances/:id', async (request, reply) => {
    const user = requireCustomer(request, reply);
    if (!user) return;
    const { id: instanceId } = request.params as any;
    const instance = getCloudInstance(instanceId);
    if (!instance || instance.user_id !== user.id) return reply.code(404).send({ error: 'Not found' });

    try {
      await agentDeleteInstance(instanceId);
    } catch {}
    softDeleteInstance(instanceId);
    logEvent(instanceId, 'deleted', 'Instance deleted by user');
    reply.send({ deleted: true });
  });

  app.get('/api/user/cloud/instances/:id/logs', async (request, reply) => {
    const user = requireCustomer(request, reply);
    if (!user) return;
    const { id: instanceId } = request.params as any;
    const instance = getCloudInstance(instanceId);
    if (!instance || instance.user_id !== user.id) return reply.code(404).send({ error: 'Not found' });

    try {
      const tail = (request.query as any)?.tail || 100;
      const data = await agentGetLogs(instanceId, tail);
      reply.send(data);
    } catch (err: any) {
      reply.code(502).send({ error: err.message });
    }
  });

  app.get('/api/user/cloud/instances/:id/refresh', async (request, reply) => {
    const user = requireCustomer(request, reply);
    if (!user) return;
    const { id: instanceId } = request.params as any;
    const instance = getCloudInstance(instanceId);
    if (!instance || instance.user_id !== user.id) return reply.code(404).send({ error: 'Not found' });

    try {
      const data = await agentGetInstance(instanceId);
      if (data.status) updateInstanceStatus(instanceId, data.status);
      reply.send({ instance: getCloudInstance(instanceId) });
    } catch (err: any) {
      reply.code(502).send({ error: err.message });
    }
  });

  function requireAdmin(request: any, reply: any) {
    const user = getSessionUser(request);
    if (!user) {
      reply.code(401).send({ error: 'Unauthorized' });
      return null;
    }
    return user;
  }

  app.get('/api/admin/cloud/instances', async (request, reply) => {
    const admin = requireAdmin(request, reply);
    if (!admin) return;

    const instances = db.prepare(`
      SELECT i.*, u.email, u.name AS user_name,
        b.price_idr, b.current_period_start, b.current_period_end, b.suspended
      FROM cloud_instances i
      LEFT JOIN users u ON u.id = i.user_id
      LEFT JOIN cloud_instance_billing b ON b.instance_id = i.id
      WHERE i.deleted_at IS NULL
      ORDER BY i.created_at DESC
    `).all();

    reply.send({ instances });
  });

  app.get('/api/admin/cloud/instances/:id', async (request, reply) => {
    const admin = requireAdmin(request, reply);
    if (!admin) return;
    const { id: instanceId } = request.params as any;
    const instance = getCloudInstance(instanceId);
    if (!instance) return reply.code(404).send({ error: 'Not found' });

    const billing = getCloudBilling(instanceId);
    const events = getInstanceEvents(instanceId, 100);
    const user = db.prepare('SELECT id, email, name FROM users WHERE id = ?').get(instance.user_id) as any;

    reply.send({ instance, billing, events, user });
  });

  app.post('/api/admin/cloud/instances/:id/stop', async (request, reply) => {
    const admin = requireAdmin(request, reply);
    if (!admin) return;
    const { id: instanceId } = request.params as any;
    const instance = getCloudInstance(instanceId);
    if (!instance) return reply.code(404).send({ error: 'Not found' });

    try {
      await agentStopInstance(instanceId);
      updateInstanceStatus(instanceId, 'stopped');
      logEvent(instanceId, 'admin_stopped', `Stopped by admin`);
      reply.send({ ok: true });
    } catch (err: any) {
      reply.code(502).send({ error: err.message });
    }
  });

  app.post('/api/admin/cloud/instances/:id/start', async (request, reply) => {
    const admin = requireAdmin(request, reply);
    if (!admin) return;
    const { id: instanceId } = request.params as any;
    const instance = getCloudInstance(instanceId);
    if (!instance) return reply.code(404).send({ error: 'Not found' });

    try {
      await agentStartInstance(instanceId);
      updateInstanceStatus(instanceId, 'running');
      logEvent(instanceId, 'admin_started', `Started by admin`);
      reply.send({ ok: true });
    } catch (err: any) {
      reply.code(502).send({ error: err.message });
    }
  });

  app.delete('/api/admin/cloud/instances/:id', async (request, reply) => {
    const admin = requireAdmin(request, reply);
    if (!admin) return;
    const { id: instanceId } = request.params as any;
    const instance = getCloudInstance(instanceId);
    if (!instance) return reply.code(404).send({ error: 'Not found' });

    try { await agentDeleteInstance(instanceId); } catch {}
    softDeleteInstance(instanceId);
    logEvent(instanceId, 'admin_deleted', `Deleted by admin`);
    reply.send({ ok: true });
  });
}
