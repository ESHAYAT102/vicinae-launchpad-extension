#!/bin/bash
set -euo pipefail

repo_url="https://github.com/ESHAYAT102/vicinae-launchpad-extension.git"
install_dir="$(mktemp -d)"

cleanup() {
  rm -rf "$install_dir"
}
trap cleanup EXIT

if ! command -v bun >/dev/null 2>&1; then
  curl -fsSL https://bun.sh/install | bash
  export BUN_INSTALL="${BUN_INSTALL:-$HOME/.bun}"
  export PATH="$BUN_INSTALL/bin:$PATH"
fi

git clone --depth=1 "$repo_url" "$install_dir"
bun install --cwd "$install_dir" --frozen-lockfile
bun run --cwd "$install_dir" build

echo "Launchpad installed for Vicinae"
