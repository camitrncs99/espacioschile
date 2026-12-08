(() => {
  const key = 'espacioschile_user';
  const baseUrl = 'http://localhost:3000';

  async function request(path, { method = 'GET', body, authenticated = false } = {}) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (authenticated) {
      const session = getSession();
      if (!session) throw new Error('Debes iniciar sesión.');
      headers.Authorization = 'Bearer ' + session.accessToken;
    }
    let response;
    try {
      response = await fetch(baseUrl + path, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body)
      });
    } catch (_) {
      throw new Error('No se pudo conectar al servidor. Comprueba que NestJS esté activo.');
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (authenticated && response.status === 401) localStorage.removeItem(key);
      const message = Array.isArray(data.message) ? data.message.join('. ') : data.message;
      throw new Error(message || 'No se pudo completar la solicitud.');
    }
    return data;
  }

  function getSession() {
    try {
      const session = JSON.parse(localStorage.getItem(key));
      return session?.isLoggedIn && session.accessToken ? session : null;
    } catch (_) { return null; }
  }

  function saveSession(data) {
    if (!data?.accessToken || !data?.user || !Array.isArray(data.user.roles)) {
      throw new Error('Respuesta de autenticación inválida.');
    }
    const u = data.user;
    const roles = u.roles;
    const rol = roles.includes('administrador') ? 'ADMIN' : roles.includes('propietario') ? 'PROPIETARIO' : 'CLIENTE';
    const session = {
      id: u.id, email: u.email, nombre: [u.firstName, u.lastName].filter(Boolean).join(' '),
      isLoggedIn: true, rol, roles, kycStatus: u.kycStatus,
      propietarioHabilitado: roles.includes('propietario'), accessToken: data.accessToken,
      fotoPerfil: u.fotoPerfil ?? null, estadoCuenta: u.estadoCuenta
    };
    localStorage.setItem(key, JSON.stringify(session));
    return session;
  }

  window.EspaciosAPI = { request, getSession, saveSession };
})();
