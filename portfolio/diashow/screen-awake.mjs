// Screen Wake Lock is deliberately scoped to a visible presentation session.
export function createScreenAwake({ api, visible = () => true, status = () => {} }) {
  let wanted = false, generation = 0, sentinel = null, pending = null, retry, recoveries = 0;
  const supported = !!api?.request;
  async function acquire() {
    if (!wanted || !visible()) return false;
    if (!supported) { status('unavailable'); return false; }
    if (sentinel && !sentinel.released) return true;
    if (pending?.generation === generation) return pending.task;
    const current = generation;
    const task = (async () => {
      await Promise.resolve();
      try {
        const lock = await api.request('screen');
        if (!wanted || generation !== current || !visible() || lock.released) { await lock.release(); return false; }
        sentinel = lock; status('active');
        lock.addEventListener('release', () => {
          if (sentinel !== lock) return;
          sentinel = null; if (!wanted) return;
          status('released');
          if (visible() && recoveries++ < 3) { clearTimeout(retry); retry = setTimeout(acquire, 250); }
        }, { once: true });
        return true;
      } catch { if (wanted && generation === current) status('unavailable'); return false; }
      finally { if (pending?.task === task) pending = null; }
    })();
    pending = { generation: current, task }; return task;
  }
  return {
    supported,
    get active() { return !!sentinel && !sentinel.released; },
    start() { if (!wanted) { wanted = true; generation++; recoveries = 0; } return acquire(); },
    ensure() { recoveries = 0; return acquire(); },
    async stop() {
      wanted = false; generation++; clearTimeout(retry); const lock = sentinel; sentinel = null; status('inactive');
      if (lock) try { await lock.release(); } catch {}
    }
  };
}
