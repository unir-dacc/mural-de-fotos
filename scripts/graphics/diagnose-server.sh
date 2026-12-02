#!/bin/sh
# Read-only snapshot. Pass --containers to query running container usage.
set -eu
printf '\n== Host and load ==\n'
uname -srmo
sed -n '/^PRETTY_NAME=/p' /etc/os-release
uptime
lscpu
free -h
df -hP .
lsblk -d -o NAME,SIZE,ROTA,TYPE,MODEL
printf '\n== GPU and device nodes ==\n'
if command -v lspci >/dev/null; then lspci -nnk | awk '/VGA|Display|3D controller/{n=5} n-->0'; fi
if [ -d /dev/dri ]; then ls -l /dev/dri; fi
for query in glxinfo vulkaninfo vainfo sensors; do
  if command -v "$query" >/dev/null; then
    case "$query" in
      glxinfo) timeout 8 "$query" -B 2>&1 || : ;;
      vulkaninfo) timeout 8 "$query" --summary 2>&1 || : ;;
      *) timeout 8 "$query" 2>&1 || : ;;
    esac
  fi
done
printf '\n== Current cgroup limits ==\n'
for metric in cpu.max memory.max pids.max; do
  if [ -r "/sys/fs/cgroup/$metric" ]; then printf '%s ' "$metric"; cat "/sys/fs/cgroup/$metric"; fi
done
if [ "${1:-}" = "--containers" ] && command -v docker >/dev/null; then
  timeout 12 docker stats --no-stream --format '{{.Name}} {{.CPUPerc}} {{.MemUsage}} {{.BlockIO}} {{.PIDs}}'
fi
