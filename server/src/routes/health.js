export async function healthRoutes(app, { pool }) {
  app.get('/health', async () => {
    await pool.query('select 1');
    return { ok: true, db: true };
  });
}
