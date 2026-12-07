// ===== Control multipágina por roles, flechas de navegación y vistas =====
let listaCatalogo = [];
let productoDetalleActual = null;
let filtroTimer = null;

function mostrarAlertaGlobal(texto, tipo = 'warning') {
  const el = $('alertaGlobal');
  if (!el) return;
  el.className = `alert alert-${tipo}`;
  el.textContent = texto;
  el.classList.remove('d-none');
}

function mostrarToast(id, texto) {
  const el = $(id);
  if (!el) return;
  el.textContent = texto;
  el.classList.remove('d-none');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('d-none'), 2500);
}

function redirigirConAlerta(destino, mensaje, tipo = 'warning') {
  if (mensaje) {
    sessionStorage.setItem('alertaPendiente', JSON.stringify({ texto: mensaje, tipo }));
  }
  location.replace(paginaArchivo(destino));
}

function protegerPagina(pagina) {
  const s = sesion();
  const esPublica = pagina === 'registro' || pagina === 'login';

  if (pagina === 'index') {
    location.replace(s ? paginaArchivo(vistaInicioPorRol(s.rol)) : 'login.html');
    return false;
  }

  if (!s && !esPublica) {
    redirigirConAlerta('login', 'Debes iniciar sesión para acceder a esta sección.', 'danger');
    return false;
  }

  if (s && esPublica) {
    location.replace(paginaArchivo(vistaInicioPorRol(s.rol)));
    return false;
  }

  if (s && !VISTAS_POR_ROL[s.rol]?.includes(pagina)) {
    const inicio = vistaInicioPorRol(s.rol);
    sessionStorage.setItem('paginaActual', inicio);
    redirigirConAlerta(inicio, `Acceso denegado: "${pagina}.html" no corresponde a tu rol (${ETIQUETA_ROL[s.rol]}).`, 'danger');
    return false;
  }

  const anterior = sessionStorage.getItem('paginaActual');
  if (s && anterior && anterior !== pagina && !TRANSICIONES[anterior]?.includes(pagina)) {
    redirigirConAlerta(anterior, `Movimiento no permitido de "${anterior}.html" hacia "${pagina}.html" según el flujo.`, 'warning');
    return false;
  }

  sessionStorage.setItem('paginaActual', pagina);

  const pendiente = sessionStorage.getItem('alertaPendiente');
  if (pendiente) {
    sessionStorage.removeItem('alertaPendiente');
    try {
      const { texto, tipo } = JSON.parse(pendiente);
      mostrarAlertaGlobal(texto, tipo);
    } catch { /* ignore */ }
  }

  return true;
}

function actualizarBadgesFavs() {
  const total = obtenerFavoritos().length;
  document.querySelectorAll('.badgeFavs').forEach(b => {
    b.textContent = total;
  });
}

function pintarMenu(pagina) {
  const s = sesion();
  const menu = $('menu');
  if (!menu) return;

  if (!s) return;

  const totalFavs = obtenerFavoritos().length;
  let html = `<span class="me-2 small">👋 <strong>${esc(s.nombre)}</strong> <span class="badge bg-danger">${esc(ETIQUETA_ROL[s.rol] || s.rol)}</span></span>`;

  if (pagina === 'catalogo') {
    html += `<a href="favoritos.html" class="btn btn-sm btn-outline-light">♥ Favoritos <span class="badge bg-danger ms-1 badgeFavs">${totalFavs}</span></a>`;
    html += '<button type="button" class="btn btn-sm btn-outline-secondary" id="cerrarSesionBtn">Cerrar sesión</button>';
  } else if (pagina === 'detalle') {
    html += '<a href="catalogo.html" class="btn btn-sm btn-outline-light">← Catálogo</a>';
    html += `<a href="favoritos.html" class="btn btn-sm btn-danger">♥ Favoritos <span class="badge bg-light text-dark ms-1 badgeFavs">${totalFavs}</span></a>`;
  } else if (pagina === 'favoritos') {
    html += '<a href="catalogo.html" class="btn btn-sm btn-outline-light">← Catálogo</a>';
  } else if (pagina === 'perfil' || pagina === 'moderador' || pagina === 'listado') {
    html += '<button type="button" class="btn btn-sm btn-outline-secondary" id="cerrarSesionBtn">Cerrar sesión</button>';
  }

  menu.innerHTML = html;

  const cerrarBtn = $('cerrarSesionBtn');
  if (cerrarBtn) {
    cerrarBtn.onclick = () => {
      sessionStorage.removeItem('sesion');
      sessionStorage.removeItem('productoActualId');
      sessionStorage.setItem('paginaActual', 'login');
      location.href = 'login.html';
    };
  }
}

// ---- Registro ----
function iniciarRegistro() {
  $('registroForm').onsubmit = async e => {
    e.preventDefault();
    const nombre = $('regNombre').value.trim();
    const correo = $('regCorreo').value.trim().toLowerCase();
    const clave = $('regClave').value;
    const rol = $('regRol').value;

    const msgEl = $('regMensaje');
    const error = await registrarUsuario(nombre, correo, clave, rol);
    if (error) {
      msgEl.className = 'mt-3 small text-danger';
      msgEl.textContent = error;
      return;
    }

    sessionStorage.setItem('ultimoCorreo', correo);
    sessionStorage.setItem('alertaPendiente', JSON.stringify({
      texto: 'Cuenta registrada con contraseña encriptada. Ahora inicia sesión.',
      tipo: 'success'
    }));
    location.href = 'login.html';
  };
}

// ---- Login ----
function iniciarLogin() {
  const ultimo = sessionStorage.getItem('ultimoCorreo');
  if (ultimo) {
    $('loginCorreo').value = ultimo;
    sessionStorage.removeItem('ultimoCorreo');
  }

  $('loginForm').onsubmit = async e => {
    e.preventDefault();
    const correo = $('loginCorreo').value.trim().toLowerCase();
    const clave = $('loginClave').value;
    const msgEl = $('loginMensaje');

    const error = await ingresarUsuario(correo, clave);
    if (error) {
      msgEl.className = 'mt-3 small text-danger';
      msgEl.textContent = error;
      return;
    }

    const s = sesion();
    location.href = paginaArchivo(vistaInicioPorRol(s.rol));
  };
}

// ---- Perfil (Soporte) ----
function pintarPerfil() {
  const s = sesion();
  if (!s) return;
  const tickets = leer('tickets');
  const filasTickets = tickets.map(t => `
    <tr>
      <td>${esc(t.de)}</td>
      <td>${esc(t.asunto)}</td>
      <td>${esc(t.fecha)}</td>
      <td><span class="badge ${t.estado === 'abierto' ? 'bg-warning text-dark' : 'bg-success'}">${esc(t.estado)}</span></td>
      <td>${t.estado === 'abierto' ? `<button type="button" class="btn btn-sm btn-success btnResolverTicket" data-id="${t.id}">Resolver</button>` : ''}</td>
    </tr>
  `).join('');

  $('contenidoPerfil').innerHTML = `
    <div class="col-md-5">
      <div class="card shadow h-100">
        <div class="card-body">
          <h5 class="card-title mb-3">Información del usuario</h5>
          <p class="mb-2"><strong>Nombre:</strong> ${esc(s.nombre)}</p>
          <p class="mb-2"><strong>Correo:</strong> ${esc(s.correo)}</p>
          <p class="mb-3"><strong>Rol:</strong> <span class="badge bg-danger">${esc(ETIQUETA_ROL[s.rol])}</span></p>
          <hr>
          <form id="perfilNombreForm" class="mt-3">
            <label for="perfilNuevoNombre" class="form-label small text-secondary">Actualizar nombre visible</label>
            <div class="input-group input-group-sm">
              <input id="perfilNuevoNombre" type="text" class="form-control" value="${esc(s.nombre)}" required>
              <button type="submit" class="btn btn-primary">Guardar</button>
            </div>
            <small id="perfilOk" class="text-success d-block mt-1"></small>
          </form>
        </div>
      </div>
    </div>
    <div class="col-md-7">
      <div class="card shadow h-100">
        <div class="card-body">
          <h5 class="card-title mb-3">Tickets de soporte</h5>
          <div class="table-responsive">
            <table class="table table-striped align-middle mb-0">
              <thead>
                <tr><th>Cliente</th><th>Asunto</th><th>Fecha</th><th>Estado</th><th>Acción</th></tr>
              </thead>
              <tbody>
                ${filasTickets || '<tr><td colspan="5" class="text-secondary">Sin tickets registrados.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  `;

  $('perfilNombreForm').onsubmit = e => {
    e.preventDefault();
    const nuevo = $('perfilNuevoNombre').value.trim();
    if (!nuevo) return;
    actualizarNombreUsuario(nuevo);
    pintarMenu('perfil');
    pintarPerfil();
    $('perfilOk').textContent = 'Nombre actualizado ✔';
  };
}

function iniciarPerfil() {
  pintarPerfil();
  $('contenidoPerfil').onclick = e => {
    const btn = e.target.closest('.btnResolverTicket');
    if (!btn) return;
    resolverTicket(btn.dataset.id);
    pintarPerfil();
  };
}

// ---- Catálogo (Cliente) ----
function tarjetaCatalogo(m) {
  const fav = esFavorito(m.imdbID);
  return `
    <div class="col-12 col-sm-6 col-md-4 col-lg-3">
      <div class="card shadow-sm h-100">
        <img src="${imgUrl(m.Poster)}" class="card-img-top p-2 poster-catalogo" alt="${esc(m.Title)}">
        <div class="card-body d-flex flex-column">
          <h6 class="card-title mb-1">${esc(m.Title)}</h6>
          <p class="card-text small text-secondary mb-3">${esc(m.Year)} · ${esc(m.Genre || 'Película')}</p>
          <div class="mt-auto d-grid gap-2">
            <a href="detalle.html?id=${encodeURIComponent(m.imdbID)}" class="btn btn-sm btn-primary btnVerDetalle" data-id="${esc(m.imdbID)}">Ver detalle</a>
            <button type="button" class="btn btn-sm ${fav ? 'btn-danger' : 'btn-outline-danger'} btnFav" data-id="${esc(m.imdbID)}">${fav ? '♥ Quitar de favoritos' : '♡ Agregar a favoritos'}</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function pintarCatalogo() {
  $('peliculas').innerHTML = listaCatalogo.map(tarjetaCatalogo).join('')
    || '<div class="col-12"><p class="text-secondary">No se encontraron películas con esos filtros.</p></div>';
  actualizarBadgesFavs();
}

async function cargarCatalogo() {
  $('peliculas').innerHTML = '<div class="col-12"><p class="text-secondary">Cargando películas desde la API...</p></div>';
  try {
    listaCatalogo = await buscarProductos($('filtro').value, $('anio').value, $('generoSelect').value, false);
    pintarCatalogo();
  } catch (err) {
    $('peliculas').innerHTML = `<div class="col-12"><p class="text-danger">${esc(err.message)}</p></div>`;
  }
}

function iniciarCatalogo() {
  $('buscarBtn').onclick = cargarCatalogo;
  $('generoSelect').onchange = cargarCatalogo;
  $('filtro').oninput = () => {
    clearTimeout(filtroTimer);
    filtroTimer = setTimeout(cargarCatalogo, 450);
  };
  $('filtro').onkeydown = e => {
    if (e.key === 'Enter') {
      clearTimeout(filtroTimer);
      cargarCatalogo();
    }
  };
  $('anio').onkeydown = e => {
    if (e.key === 'Enter') cargarCatalogo();
  };

  $('peliculas').onclick = e => {
    const linkDetalle = e.target.closest('.btnVerDetalle');
    if (linkDetalle) {
      sessionStorage.setItem('productoActualId', linkDetalle.dataset.id);
      return;
    }

    const btnFav = e.target.closest('.btnFav');
    if (btnFav) {
      const prod = listaCatalogo.find(x => x.imdbID === btnFav.dataset.id);
      if (!prod) return;
      const agregado = alternarFavorito(prod);
      pintarCatalogo();
      mostrarToast('catalogoToast', agregado ? `"${prod.Title}" se agregó a favoritos.` : `"${prod.Title}" se quitó de favoritos.`);
    }
  };

  $('ticketBtn').onclick = () => {
    const txt = $('ticketTexto').value.trim();
    if (!txt) return;
    abrirTicket(txt);
    $('ticketTexto').value = '';
    $('ticketOk').textContent = 'Ticket enviado a soporte ✔';
  };

  cargarCatalogo();
}

// ---- Detalle (Cliente) ----
async function cargarDetalle(id) {
  $('detalleContenido').innerHTML = '<p class="text-secondary mb-0">Cargando detalle de la película...</p>';
  try {
    const m = await obtenerDetalleProducto(id);
    productoDetalleActual = m;
    const fav = esFavorito(m.imdbID);
    const resenas = leer('resenas').filter(r => r.peli === id && !r.oculta);

    $('detalleContenido').innerHTML = `
      <div class="row g-4">
        <div class="col-md-4 text-center">
          <img src="${imgUrl(m.Poster)}" class="img-fluid rounded" alt="${esc(m.Title)}">
        </div>
        <div class="col-md-8 d-flex flex-column">
          <h3 class="mb-2">${esc(m.Title)} (${esc(m.Year)})</h3>
          <p class="text-secondary mb-2">
            <strong>Categoría / Género:</strong> ${esc(m.Genre || 'N/A')} ·
            <strong>Director:</strong> ${esc(m.Director || 'N/A')} ·
            <strong>IMDb:</strong> ⭐ ${esc(m.imdbRating || 'N/A')}
          </p>
          <p class="mb-4">${esc(m.Plot || 'Sin sinopsis disponible.')}</p>

          <div class="d-flex flex-wrap align-items-center gap-2 mb-4">
            <button id="detalleFavBtn" type="button" class="btn ${fav ? 'btn-danger' : 'btn-outline-danger'}">${fav ? '♥ Quitar de favoritos' : '♡ Agregar a favoritos'}</button>
            <a href="favoritos.html" class="btn btn-outline-light">Ir a favoritos →</a>
          </div>

          <hr class="mt-auto">
          <h6>Reseñas</h6>
          <div class="mb-3">
            ${resenas.map(r => `<p class="mb-2"><strong>${esc(r.autor)}</strong> ${'★'.repeat(r.estrellas)} <small class="text-secondary">${esc(r.fecha)}</small><br>${esc(r.texto)}</p>`).join('') || '<p class="text-secondary small">Aún no hay reseñas.</p>'}
          </div>
          <div class="input-group">
            <select id="estrellas" class="form-select" style="max-width:85px">
              ${[5, 4, 3, 2, 1].map(n => `<option value="${n}">${n} ★</option>`).join('')}
            </select>
            <input id="textoResena" type="text" class="form-control" placeholder="Escribe tu reseña...">
            <button type="button" class="btn btn-primary" id="publicarResenaBtn">Publicar</button>
          </div>
        </div>
      </div>
    `;
    actualizarBadgesFavs();
  } catch (err) {
    $('detalleContenido').innerHTML = `<p class="text-danger mb-0">${esc(err.message)}</p>`;
  }
}

function iniciarDetalle() {
  const params = new URLSearchParams(location.search);
  const id = params.get('id') || sessionStorage.getItem('productoActualId');
  if (!id) {
    location.replace('catalogo.html');
    return;
  }
  sessionStorage.setItem('productoActualId', id);
  cargarDetalle(id);

  $('detalleContenido').onclick = e => {
    if (e.target.closest('#detalleFavBtn') && productoDetalleActual) {
      const agregado = alternarFavorito(productoDetalleActual);
      cargarDetalle(productoDetalleActual.imdbID);
      mostrarToast('detalleToast', agregado ? `"${productoDetalleActual.Title}" se agregó a favoritos.` : `"${productoDetalleActual.Title}" se quitó de favoritos.`);
      return;
    }

    if (e.target.closest('#publicarResenaBtn') && productoDetalleActual) {
      const txt = $('textoResena').value.trim();
      if (!txt) return;
      resenar(productoDetalleActual.imdbID, productoDetalleActual.Title, +$('estrellas').value, txt);
      cargarDetalle(productoDetalleActual.imdbID);
    }
  };
}

// ---- Favoritos (Cliente) ----
function pintarFavoritos() {
  const favs = obtenerFavoritos();
  $('contadorFavs').textContent = `(${favs.length})`;

  if (!favs.length) {
    $('contenidoFavoritos').innerHTML = `
      <div class="card p-4 text-center">
        <p class="text-secondary mb-3">Aún no tienes películas en favoritos.</p>
        <div>
          <a href="catalogo.html" class="btn btn-primary">Explorar catálogo</a>
        </div>
      </div>
    `;
    $('accionesFavoritos').hidden = true;
    return;
  }

  $('contenidoFavoritos').innerHTML = favs.map(m => `
    <div class="list-group-item d-flex align-items-center justify-content-between gap-3 bg-dark border-secondary">
      <div class="d-flex align-items-center gap-3">
        <img src="${imgUrl(m.Poster)}" class="poster-mini" alt="${esc(m.Title)}">
        <div>
          <h6 class="mb-0">${esc(m.Title)}</h6>
          <small class="text-secondary">${esc(m.Year)} · ${esc(m.Genre || 'Película')}</small>
        </div>
      </div>
      <button type="button" class="btn btn-sm btn-outline-danger btnQuitarFav" data-id="${esc(m.imdbID)}">Quitar</button>
    </div>
  `).join('');

  $('accionesFavoritos').hidden = false;
}

function iniciarFavoritos() {
  pintarFavoritos();

  $('contenidoFavoritos').onclick = e => {
    const btn = e.target.closest('.btnQuitarFav');
    if (!btn) return;
    eliminarFavorito(btn.dataset.id);
    pintarFavoritos();
  };

  $('vaciarBtn').onclick = () => {
    vaciarFavoritos();
    pintarFavoritos();
  };
}

// ---- Listado General de Productos o Servicios (Administrador) ----
async function cargarListadoAdmin() {
  $('contenidoListado').innerHTML = '<p class="text-secondary">Cargando listado general desde la API...</p>';
  try {
    const productos = await buscarProductos('', '', '', true);
    const ocultos = ocultosAdmin();
    $('contenidoListado').innerHTML = `
      <div class="table-responsive card">
        <table class="table table-dark table-striped align-middle mb-0">
          <thead>
            <tr>
              <th>Imagen</th>
              <th>Código</th>
              <th>Nombre / Título</th>
              <th>Categoría</th>
              <th>Año</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            ${productos.map(p => {
              const oculto = ocultos.includes(p.imdbID);
              return `
                <tr>
                  <td><img src="${imgUrl(p.Poster)}" class="poster-mini" alt="${esc(p.Title)}"></td>
                  <td><code>${esc(p.imdbID)}</code></td>
                  <td>${esc(p.Title)}</td>
                  <td>${esc(p.Genre || 'Película')}</td>
                  <td>${esc(p.Year)}</td>
                  <td>
                    <span class="badge ${oculto ? 'bg-secondary' : 'bg-success'}">${oculto ? 'Oculto' : 'Activo'}</span>
                  </td>
                  <td class="text-nowrap">
                    <button type="button" class="btn btn-sm btn-outline-warning btnAlternarOculto" data-id="${esc(p.imdbID)}">${oculto ? 'Mostrar' : 'Ocultar'}</button>
                    ${p.esPersonalizado ? `<button type="button" class="btn btn-sm btn-outline-danger btnEliminarCustom ms-1" data-id="${esc(p.imdbID)}">Eliminar</button>` : ''}
                  </td>
                </tr>
              `;
            }).join('') || '<tr><td colspan="7" class="text-secondary">Sin registros.</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
  } catch (err) {
    $('contenidoListado').innerHTML = `<p class="text-danger">${esc(err.message)}</p>`;
  }
}

function iniciarListado() {
  cargarListadoAdmin();

  $('adminProductoForm').onsubmit = e => {
    e.preventDefault();
    const titulo = $('adminProdTitulo').value.trim();
    const categoria = $('adminProdCategoria').value;
    const anio = $('adminProdAnio').value.trim();
    if (!titulo || !anio) return;
    agregarProductoPersonalizado(titulo, categoria, anio);
    $('adminProductoForm').reset();
    $('adminProdAnio').value = '2025';
    cargarListadoAdmin();
  };

  $('contenidoListado').onclick = e => {
    const bOculto = e.target.closest('.btnAlternarOculto');
    if (bOculto) {
      alternarOcultoAdmin(bOculto.dataset.id);
      cargarListadoAdmin();
      return;
    }
    const bElim = e.target.closest('.btnEliminarCustom');
    if (bElim) {
      eliminarProductoPersonalizado(bElim.dataset.id);
      cargarListadoAdmin();
    }
  };
}

// ---- Moderación de reseñas (Moderador) ----
function pintarModerador() {
  const resenas = leer('resenas');
  $('contenidoModerador').innerHTML = `
    <div class="table-responsive card">
      <table class="table table-dark table-striped align-middle mb-0">
        <thead>
          <tr>
            <th>Película</th>
            <th>Autor</th>
            <th>★</th>
            <th>Reseña</th>
            <th>Estado</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${resenas.map(r => `
            <tr>
              <td>${esc(r.titulo)}</td>
              <td>${esc(r.autor)}</td>
              <td>${'★'.repeat(r.estrellas)}</td>
              <td>${esc(r.texto)}</td>
              <td><span class="badge ${r.oculta ? 'bg-secondary' : 'bg-success'}">${r.oculta ? 'Oculta' : 'Visible'}</span></td>
              <td class="text-nowrap">
                <button type="button" class="btn btn-sm btn-outline-warning btnAlternarResena" data-id="${r.id}">${r.oculta ? 'Mostrar' : 'Ocultar'}</button>
                <button type="button" class="btn btn-sm btn-outline-danger btnEliminarResena ms-1" data-id="${r.id}">Eliminar</button>
              </td>
            </tr>
          `).join('') || '<tr><td colspan="6" class="text-secondary">Aún no hay reseñas publicadas.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}

function iniciarModerador() {
  pintarModerador();
  $('contenidoModerador').onclick = e => {
    const bAlt = e.target.closest('.btnAlternarResena');
    if (bAlt) {
      alternarOcultaResena(bAlt.dataset.id);
      pintarModerador();
      return;
    }
    const bElim = e.target.closest('.btnEliminarResena');
    if (bElim) {
      eliminarResena(bElim.dataset.id);
      pintarModerador();
    }
  };
}

// ---- Arranque por página ----
(function arrancar() {
  const pagina = document.body.dataset.pagina;
  if (!protegerPagina(pagina)) return;

  pintarMenu(pagina);

  if (pagina === 'registro') iniciarRegistro();
  else if (pagina === 'login') iniciarLogin();
  else if (pagina === 'perfil') iniciarPerfil();
  else if (pagina === 'catalogo') iniciarCatalogo();
  else if (pagina === 'detalle') iniciarDetalle();
  else if (pagina === 'favoritos') iniciarFavoritos();
  else if (pagina === 'moderador') iniciarModerador();
  else if (pagina === 'listado') iniciarListado();
})();
