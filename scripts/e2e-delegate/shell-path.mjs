// Git runs core.sshCommand and GIT_SSH_COMMAND through sh, which reads `\` as an escape, and fake-ssh.sh
// puts E2E_REMOTES into a sed replacement; Git for Windows' sh accepts `C:/…`, so Windows paths go in with `/`.
export function shellPath(file) {
  return file.replace(/\\/g, '/');
}
