set -eu
[ "$(uname -s)" = Linux ] || exit 61
case "$(uname -m)" in
    aarch64|arm64) arch=arm64 ;;
    armv7l|armv8l)
        # uname alone cannot distinguish ARM CPUs without a suitable FPU.
        arch=
        [ -r /proc/cpuinfo ] || exit 61
        while IFS= read -r line; do
            case "$line" in
                Features*vfpv3*|Features*vfpv4*|Features*asimd*) arch=armv7hf; break ;;
            esac
        done < /proc/cpuinfo
        [ -n "$arch" ] || exit 61 ;;
    x86_64|amd64) arch=x86_64 ;;
    *) exit 61 ;;
esac
for tool in id sha256sum mkdir mktemp cat chmod rm ln mv; do
    command -v "$tool" >/dev/null 2>&1 || exit 63
done
case "$HOME" in /*) ;; *) exit 62 ;; esac
user=$(id -un)
dir="$HOME/.local/bin"
dest="$dir/lazyterm-agent"
inspect_target() {
    [ ! -L "$HOME/.local" ] && [ ! -L "$dir" ] && [ ! -L "$dest" ] || exit 62
    old=absent
    if [ -e "$dest" ]; then
        [ -f "$dest" ] && [ -r "$dest" ] || exit 62
        old=$(sha256sum < "$dest")
        old=${old%% *}
    fi
    metadata=$(printf 'LAZYTERM_INSTALL_V1\t%s\t%s\t%s\t%s' "$arch" "$user" "$dest" "$old")
}
inspect_target
