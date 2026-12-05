// Shared sign-in, account access, and display preferences for the ironydarc.me portals.
//
// Every portal keeps the Supabase session in a cookie on the parent domain instead of
// per-site localStorage, so one sign-in works on all of them. Theme and text size live in a
// second cookie. A third cookie holds the account's role as a display hint only (which
// portals to offer); the database enforces access. On other hosts (localhost, previews) the
// cookies are host-only, and when cookies are blocked everything falls back to localStorage.
//
// Keep this file identical in every portal.
(() => {
  const PARENT = 'ironydarc.me'
  const PREFS_COOKIE = 'ironydarc-prefs'
  const ROLE_COOKIE = 'ironydarc-role'
  const APPS_KEY = 'ironydarc-apps'
  const MOVED_PREFIX = 'ironydarc-moved:'
  const CHUNK_SIZE = 3000
  const MAX_AGE = 60 * 60 * 24 * 400
  const host = window.location.hostname
  const domain = host === PARENT || host.endsWith(`.${PARENT}`) ? `; Domain=${PARENT}` : ''
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''

  function jar() {
    const result = {}
    const raw = document.cookie
    if (!raw) return result
    for (const part of raw.split('; ')) {
      const index = part.indexOf('=')
      if (index > 0) result[part.slice(0, index)] = part.slice(index + 1)
    }
    return result
  }

  function writeCookie(name, value, maxAge) {
    document.cookie = `${name}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax${domain}${secure}`
  }

  function local(action, key, value) {
    try {
      if (action === 'get') return window.localStorage.getItem(key)
      if (action === 'set') window.localStorage.setItem(key, value)
      if (action === 'remove') window.localStorage.removeItem(key)
    } catch (error) {
      // Storage can be unavailable in private modes; the cookie copy still works.
    }
    return null
  }

  const cookiesWork = (() => {
    try {
      writeCookie('ironydarc-test', '1', 60)
      const works = jar()['ironydarc-test'] === '1'
      writeCookie('ironydarc-test', '', 0)
      return works
    } catch (error) {
      return false
    }
  })()

  // Large values (a session is 2–4 KB) are split across numbered cookies: key.0, key.1, …
  function readChunks(key) {
    const cookies = jar()
    let value = ''
    for (let index = 0; cookies[`${key}.${index}`] !== undefined; index += 1) value += cookies[`${key}.${index}`]
    if (!value) return null
    try {
      return decodeURIComponent(value)
    } catch (error) {
      return null
    }
  }

  function clearChunks(key, from) {
    const cookies = jar()
    for (let index = from; cookies[`${key}.${index}`] !== undefined; index += 1) writeCookie(`${key}.${index}`, '', 0)
  }

  function writeChunks(key, value) {
    const encoded = encodeURIComponent(value)
    const count = Math.max(1, Math.ceil(encoded.length / CHUNK_SIZE))
    for (let index = 0; index < count; index += 1) {
      writeCookie(`${key}.${index}`, encoded.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE), MAX_AGE)
    }
    clearChunks(key, count)
    return readChunks(key) === value
  }

  // One-time move of a session saved by the earlier per-site setup. The local copy is removed
  // either way, so signing out on one portal can never be undone by an old copy on the other.
  const checked = new Set()
  function moveOldCopy(key) {
    if (checked.has(key)) return
    checked.add(key)
    if (local('get', MOVED_PREFIX + key)) return
    const old = local('get', key)
    if (old && readChunks(key) === null) writeChunks(key, old)
    local('remove', key)
    local('set', MOVED_PREFIX + key, '1')
  }

  const storage = {
    getItem(key) {
      if (!cookiesWork) return local('get', key)
      moveOldCopy(key)
      const value = readChunks(key)
      return value !== null ? value : local('get', key)
    },
    setItem(key, value) {
      if (cookiesWork && writeChunks(key, value)) {
        local('remove', key)
        return
      }
      local('set', key, value)
    },
    removeItem(key) {
      if (cookiesWork) clearChunks(key, 0)
      local('remove', key)
    }
  }

  function readPrefs() {
    const raw = jar()[PREFS_COOKIE]
    if (!raw) return null
    try {
      const value = JSON.parse(decodeURIComponent(raw))
      return value && typeof value === 'object' ? value : null
    } catch (error) {
      return null
    }
  }

  function writePrefs(next) {
    if (!cookiesWork) return
    const merged = { ...(readPrefs() || {}), ...next }
    const clean = {}
    if (merged.theme === 'light' || merged.theme === 'dark') clean.theme = merged.theme
    if (['md', 'lg', 'xl'].includes(merged.textSize)) clean.textSize = merged.textSize
    writeCookie(PREFS_COOKIE, encodeURIComponent(JSON.stringify(clean)), MAX_AGE)
  }

  function readRole() {
    const value = jar()[ROLE_COOKIE]
    return value === 'owner' || value === 'member' ? value : ''
  }

  function writeRole(role) {
    if (!cookiesWork) return
    if (role === 'owner' || role === 'member') writeCookie(ROLE_COOKIE, role, MAX_AGE)
    else writeCookie(ROLE_COOKIE, '', 0)
  }

  // Portals offered in the switcher. Only the portals this account can open ever reach the
  // browser: the list comes from portal_apps, filtered by the database for the signed-in role.
  const DEFAULT_APPS = [
    { id: 'learn', name: 'Learning Portal', detail: 'Courses, lessons, and quizzes', href: 'https://learn.ironydarc.me/', glyph: '<path d="M14 26 32 18l18 8-18 8z"/><path d="M21 31v9c0 3 5 6 11 6s11-3 11-6v-9"/>' },
    { id: 'study', name: 'Study Tracker', detail: 'Daily study time and reports', href: 'https://study.ironydarc.me/', glyph: '<circle cx="32" cy="36" r="14"/><path d="M32 29v8l5 3M27 14h10M32 14v8"/>' }
  ]

  function cleanApps(list) {
    if (!Array.isArray(list)) return null
    const apps = list
      .filter((app) => app && /^[a-z]{2,20}$/.test(app.id) && /^https:\/\/[^\s"<>]+$/.test(app.href))
      .map((app) => ({ id: app.id, name: String(app.name || ''), detail: String(app.detail || ''), href: app.href, glyph: String(app.glyph || '') }))
    return apps.length ? apps : null
  }

  function appIcon(glyph) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="18" fill="#3f6b57"/><g fill="none" stroke="#f2efe9" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${glyph}</g></svg>`
    return `data:image/svg+xml,${encodeURIComponent(svg)}`
  }

  /** Switcher entries from this browser's last check (or the default pair), with icons. */
  function cachedApps() {
    let apps = null
    try {
      apps = cleanApps(JSON.parse(local('get', APPS_KEY) || 'null'))
    } catch (error) {
      apps = null
    }
    if (apps && readRole() !== 'owner' && apps.length > DEFAULT_APPS.length) apps = null
    return (apps || DEFAULT_APPS).map((app) => ({ ...app, icon: appIcon(app.glyph) }))
  }

  /**
   * Reads the signed-in account's role and portals. Resolves to { role, apps }, where role is
   * 'owner', 'member', or '' (no access). Rejects when the network or database fails, so a
   * caller can keep its cached view instead of treating an outage as "no access".
   */
  async function loadAccess(client) {
    const [roleResult, appsResult] = await Promise.all([
      client.rpc('portal_role'),
      client.from('portal_apps').select('id,name,detail,href,glyph,sort').order('sort')
    ])
    if (roleResult.error) throw roleResult.error
    const role = roleResult.data === 'owner' || roleResult.data === 'member' ? roleResult.data : ''
    writeRole(role)
    const apps = appsResult.error ? null : cleanApps(appsResult.data)
    if (apps) local('set', APPS_KEY, JSON.stringify(apps))
    else local('remove', APPS_KEY)
    return { role, apps: cachedApps() }
  }

  /** Forgets the role hint and portal list, for example when signing out. */
  function forgetAccess() {
    writeRole('')
    local('remove', APPS_KEY)
  }

  window.IronydarcSession = Object.freeze({
    storage, readPrefs, writePrefs, shared: cookiesWork,
    readRole, loadAccess, cachedApps, forgetAccess
  })
})()
