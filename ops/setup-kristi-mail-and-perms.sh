#!/usr/bin/env bash
# Audited Root Setup for Kristi AI v3.0 on KMJ-elite:
# 1. Configures kristi@kmjtechno.com Postfix sender identity (if Postfix is installed).
# 2. Installs a strictly allowlisted, zero-wildcard /etc/sudoers.d/kmj-kristi policy for kmjkristicb.
# 3. Ensures KRISTI_EMAIL=kristi@kmjtechno.com is present in the protected service env file.
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root: bash ops/setup-kristi-mail-and-perms.sh"
  return 1 2>/dev/null || true
fi

KRISTI_USER="kmjkristicb"
KRISTI_EMAIL="${KRISTI_EMAIL:-kristi@kmjtechno.com}"
SUDOERS_FILE="/etc/sudoers.d/kmj-kristi"

echo "[1/3] Configuring strictly allowlisted zero-wildcard sudoers for ${KRISTI_USER}..."
TMP_SUDO="$(mktemp)"
cat > "${TMP_SUDO}" <<EOF
# Managed by Kristi AI v5.0 — strictly allowlisted, zero wildcards
${KRISTI_USER} ALL=(root) NOPASSWD: /usr/bin/systemctl restart kmj-kristi-jarvis.service, /usr/bin/systemctl is-active kmj-kristi-jarvis.service, /usr/bin/systemctl is-active nginx, /usr/bin/systemctl is-active postgresql, /usr/bin/systemctl is-active postfix, /usr/bin/systemctl is-active php8.4-fpm, /usr/bin/systemctl is-active kmj-codebridge-kmj-kristi.service
EOF
chmod 0440 "${TMP_SUDO}"
if visudo -cf "${TMP_SUDO}" >/dev/null; then
  install -o root -g root -m 0440 "${TMP_SUDO}" "${SUDOERS_FILE}"
  rm -f "${TMP_SUDO}"
  echo "  OK: ${SUDOERS_FILE} validated and installed."
else
  rm -f "${TMP_SUDO}"
  echo "  WARN: visudo validation failed; sudoers unchanged."
fi

echo "[2/3] Checking Postfix sender identity (${KRISTI_EMAIL})..."
if command -v postconf >/dev/null 2>&1 && [ -x /usr/sbin/sendmail ]; then
  if [ -f /etc/aliases ] && ! grep -q '^kristi:' /etc/aliases; then
    echo "kristi: root" >> /etc/aliases
    newaliases >/dev/null 2>&1 || true
    echo "  OK: Added kristi alias in /etc/aliases."
  fi
  if [ -f /etc/postfix/virtual ] && ! grep -q "^${KRISTI_EMAIL}" /etc/postfix/virtual; then
    echo "${KRISTI_EMAIL} root" >> /etc/postfix/virtual
    postmap /etc/postfix/virtual >/dev/null 2>&1 || true
    echo "  OK: Added ${KRISTI_EMAIL} in /etc/postfix/virtual."
  fi
  systemctl reload postfix >/dev/null 2>&1 || true
  echo "  OK: Postfix ready for ${KRISTI_EMAIL} via /usr/sbin/sendmail."
else
  echo "  INFO: Postfix /usr/sbin/sendmail not detected; MailBridge will queue drafts safely until Postfix is enabled."
fi

echo "[3/3] Checking Kristi service environment for KRISTI_EMAIL..."
for ENV_FILE in /etc/kmj-kristi/env /etc/kmj-kristi/jarvis.env /var/lib/kmj-kristi/.env; do
  if [ -f "${ENV_FILE}" ]; then
    if ! grep -q '^KRISTI_EMAIL=' "${ENV_FILE}"; then
      echo "KRISTI_EMAIL=${KRISTI_EMAIL}" >> "${ENV_FILE}"
      echo "  OK: Added KRISTI_EMAIL=${KRISTI_EMAIL} to ${ENV_FILE}."
    else
      echo "  OK: KRISTI_EMAIL already set in ${ENV_FILE}."
    fi
  fi
done

echo "Kristi AI v3.0 root permissions & mail identity setup complete."
