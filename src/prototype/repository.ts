// The prototype's only virtual Git worktree. Selection, writing, pushing
// and pulling remain separate operations. No host paths are accepted.
export const repository = {
  path: 'memory://ops',
  selected: false,
  local: '',
  remote: '',
};

export function isRepository(path: unknown) {
  return repository.selected && path === repository.path;
}

export function configFile(path: unknown) {
  if (!repository.selected || path !== repository.path + '/lazy-term-config.json') {
    throw new Error('LazyTerm Prototype: only the selected in-memory configuration is available.');
  }
  return repository;
}

export function push() {
  if (!repository.selected || !repository.local) throw new Error('No local configuration.');
  repository.remote = repository.local;
}

export function pull(invalid: boolean) {
  if (!repository.selected || (!invalid && !repository.remote)) throw new Error('No remote configuration.');
  repository.local = invalid ? '{"terminal-sessions-v10":{"state":{"nodes":false}}}' : repository.remote;
}
