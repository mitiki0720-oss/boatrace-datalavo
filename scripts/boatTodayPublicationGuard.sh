# A hold ends this step before any remaining generator/stage/commit/push command.
# Errors keep their nonzero exit status; they are never converted to success.
boat_publication_guard() {
  local guard_rc=0
  node scripts/boatTodayPublicationGuard.mjs "$@" || guard_rc=$?
  if [ "$guard_rc" -eq 20 ]; then exit 0; fi
  if [ "$guard_rc" -ne 0 ]; then exit "$guard_rc"; fi
}
