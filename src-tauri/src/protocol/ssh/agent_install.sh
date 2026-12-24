# Runs after agent_probe.sh in the same shell. Substitutions are digests and the bundled numeric version.
check_target() {
    fingerprint=$(printf '%s' "$metadata" | sha256sum)
    [ "${fingerprint%% *}" = '@TARGET@' ] || exit 64
}
check_target
umask 077
mkdir -p "$dir"
tmp=$(mktemp "$dir/.lazyterm-agent.XXXXXXXX")
trap 'rm -f "$tmp"' EXIT
trap 'exit 1' HUP INT TERM
printf 'LAZYTERM_UPLOAD_READY\n'
cat > "$tmp"
digest=$(sha256sum < "$tmp")
[ "${digest%% *}" = '@BINARY@' ] || exit 65
chmod 700 "$tmp"
listing=$("$tmp" --client list) || exit 66
case "$listing" in
    'LAZYTERM_AGENT_V1
VERSION @VERSION@'|'LAZYTERM_AGENT_V1
VERSION @VERSION@
'*) ;;
    *) exit 66 ;;
esac
inspect_target
check_target
if [ "$old" = absent ]; then
    ln -T "$tmp" "$dest"
else
    mv -fT "$tmp" "$dest"
fi
printf 'LAZYTERM_INSTALLED\n'
