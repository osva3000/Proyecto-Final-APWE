// ===== MovieZone · datos, encriptación, API, favoritos y flujo multipágina =====
const API_KEY = '28903cdc';
const ROLES = ['cliente', 'soporte', 'moderador', 'admin'];
const ETIQUETA_ROL = {
  cliente: 'Cliente',
  soporte: 'Soporte',
  moderador: 'Moderador de reseñas',
  admin: 'Administrador'
};

const VISTAS_POR_ROL = {
  soporte: ['perfil'],
  cliente: ['catalogo', 'detalle', 'favoritos'],
  moderador: ['moderador'],
  admin: ['listado']
};

const TRANSICIONES = {
  registro: ['login'],
  login: ['registro', 'perfil', 'catalogo', 'moderador', 'listado'],
  perfil: ['login'],
  moderador: ['login'],
  listado: ['login'],
  catalogo: ['login', 'detalle', 'favoritos'],
  detalle: ['catalogo', 'favoritos'],
  favoritos: ['catalogo']
};

const $ = id => document.getElementById(id);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const leer = (k, d = []) => JSON.parse(localStorage.getItem(k)) || d;
const guardar = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const sesion = () => JSON.parse(sessionStorage.getItem('sesion'));
const hoy = () => new Date().toLocaleDateString('es-MX');
const imgUrl = p => (p && p !== 'N/A' ? p : 'https://via.placeholder.com/300x440/191922/ffffff?text=MovieZone');
const vistaInicioPorRol = rol => (VISTAS_POR_ROL[rol] ? VISTAS_POR_ROL[rol][0] : 'login');
const paginaArchivo = pagina => `${pagina}.html`;

// ---- Encriptación de contraseñas (SHA-256 con salt) ----
function sha256Puro(ascii) {
  const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount));
  const maxWord = Math.pow(2, 32);
  let result = '';
  const words = [];
  const asciiBitLength = ascii.length * 8;
  const hash = [];
  const k = [];
  let primeCounter = 0;
  const isComposite = {};

  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  ascii += '\x80';
  while (ascii.length % 64 - 56) ascii += '\x00';
  for (let i = 0; i < ascii.length; i++) {
    const j = ascii.charCodeAt(i);
    if (j >> 8) return '';
    words[i >> 2] |= j << ((3 - i) % 4) * 8;
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length;) {
    const w = words.slice(j, j += 16);
    const oldHash = hash.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15], w2 = w[i - 2];
      const a = hash[0], e = hash[4];
      const temp1 = hash[7]
        + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
        + ((e & hash[5]) ^ ((~e) & hash[6]))
        + k[i]
        + (w[i] = i < 16 ? w[i] : (
          w[i - 16]
          + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
          + w[i - 7]
          + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
        ) | 0);
      const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
        + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }
    for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

async function sha256Hex(texto) {
  const bytes = new TextEncoder().encode(texto);
  if (window.crypto && window.crypto.subtle) {
    const digest = await window.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  const utf8Binary = Array.from(bytes).map(b => String.fromCharCode(b)).join('');
  return sha256Puro(utf8Binary);
}

function generarSalt() {
  if (window.crypto && window.crypto.getRandomValues) {
    const arr = new Uint8Array(12);
    window.crypto.getRandomValues(arr);
    return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  return Math.random().toString(36).slice(2, 14);
}

async function encriptarClave(clave) {
  const salt = generarSalt();
  const hash = await sha256Hex(`${salt}:${clave}`);
  return `sha256$${salt}$${hash}`;
}

async function verificarClave(claveIngresada, claveGuardada) {
  if (!claveGuardada || !claveGuardada.startsWith('sha256$')) return false;
  const [, salt, hashEsperado] = claveGuardada.split('$');
  const hashActual = await sha256Hex(`${salt}:${claveIngresada}`);
  return hashActual === hashEsperado;
}

// ---- Usuarios y sesión ----
async function registrarUsuario(nombre, correo, clave, rol) {
  if (!nombre || !correo || !clave || !ROLES.includes(rol)) {
    return 'Todos los campos (Nombre, Correo, Contraseña y Rol) son obligatorios.';
  }
  const us = leer('usuarios');
  if (us.some(u => u.correo === correo)) return 'Ese correo ya está registrado.';
  const claveEncriptada = await encriptarClave(clave);
  guardar('usuarios', [...us, { id: Date.now(), nombre, correo, clave: claveEncriptada, rol }]);
  return null;
}

async function ingresarUsuario(correo, clave) {
  const u = leer('usuarios').find(x => x.correo === correo);
  if (!u) return 'Correo o contraseña incorrectos.';
  const valida = await verificarClave(clave, u.clave);
  if (!valida) return 'Correo o contraseña incorrectos.';
  sessionStorage.setItem('sesion', JSON.stringify({
    id: u.id,
    nombre: u.nombre,
    correo: u.correo,
    rol: u.rol
  }));
  sessionStorage.setItem('paginaActual', 'login');
  return null;
}

function actualizarNombreUsuario(nuevoNombre) {
  const s = sesion();
  if (!s || !nuevoNombre) return;
  const usuarios = leer('usuarios').map(u => (u.id === s.id ? { ...u, nombre: nuevoNombre } : u));
  guardar('usuarios', usuarios);
  sessionStorage.setItem('sesion', JSON.stringify({ ...s, nombre: nuevoNombre }));
}

// ---- Películas (OMDb API + Gestión Admin) ----
const detalleCache = new Map();
const SEMILLA_CATEGORIA = {
  Action: 'avengers',
  Comedy: 'comedy',
  Drama: 'drama',
  Horror: 'horror',
  'Sci-Fi': 'matrix',
  Animation: 'toy',
  Adventure: 'indiana'
};

function productosPersonalizados() {
  return leer('productos_custom', []);
}

function agregarProductoPersonalizado(titulo, categoria, anio) {
  const nuevo = {
    imdbID: 'custom_' + Date.now(),
    Title: titulo,
    Year: anio,
    Genre: categoria,
    Director: 'MovieZone Original',
    Actors: 'Catálogo exclusivo',
    Runtime: '120 min',
    imdbRating: '9.0',
    Plot: 'Película agregada desde el panel de Administración.',
    Poster: 'N/A',
    esPersonalizado: true
  };
  guardar('productos_custom', [nuevo, ...productosPersonalizados()]);
  return nuevo;
}

function eliminarProductoPersonalizado(id) {
  guardar('productos_custom', productosPersonalizados().filter(p => p.imdbID !== id));
}

function ocultosAdmin() {
  return leer('productos_ocultos', []);
}

function alternarOcultoAdmin(imdbID) {
  const ocultos = ocultosAdmin();
  const nuevo = ocultos.includes(imdbID) ? ocultos.filter(x => x !== imdbID) : [...ocultos, imdbID];
  guardar('productos_ocultos', nuevo);
}

async function omdb(params) {
  const resp = await fetch(`https://www.omdbapi.com/?apikey=${API_KEY}&${params}`);
  if (!resp.ok) throw new Error('No se pudo conectar con la API de OMDb.');
  return resp.json();
}

async function obtenerDetalleProducto(id) {
  const custom = productosPersonalizados().find(p => p.imdbID === id);
  if (custom) return custom;
  if (detalleCache.has(id)) return detalleCache.get(id);

  const d = await omdb('i=' + encodeURIComponent(id) + '&plot=full');
  if (d.Response === 'False') throw new Error(d.Error || 'Película no encontrada.');
  detalleCache.set(id, d);
  return d;
}

async function buscarProductos(texto = '', anio = '', categoria = '', incluirOcultos = false) {
  const qLimpio = texto.trim();
  const queryApi = qLimpio || SEMILLA_CATEGORIA[categoria] || 'batman';
  const yParam = anio.trim() ? `&y=${encodeURIComponent(anio.trim())}` : '';
  const data = await omdb(`type=movie&s=${encodeURIComponent(queryApi)}${yParam}`);

  let apiItems = [];
  if (data.Response === 'True' && Array.isArray(data.Search)) {
    apiItems = await Promise.all(
      data.Search.slice(0, 8).map(async item => {
        try {
          return await obtenerDetalleProducto(item.imdbID);
        } catch {
          return { ...item, Genre: 'Movie' };
        }
      })
    );
  } else if (data.Error && !/not found|Too many/i.test(data.Error)) {
    throw new Error(data.Error);
  }

  const ocultos = ocultosAdmin();
  const combinados = [...productosPersonalizados(), ...apiItems];

  return combinados.filter(p => {
    if (!incluirOcultos && ocultos.includes(p.imdbID)) return false;
    const coincideTexto = !qLimpio
      || (p.Title || '').toLowerCase().includes(qLimpio.toLowerCase())
      || (p.Genre || '').toLowerCase().includes(qLimpio.toLowerCase());
    const coincideCategoria = !categoria || (p.Genre || '').toLowerCase().includes(categoria.toLowerCase());
    const coincideAnio = !anio.trim() || String(p.Year || '').includes(anio.trim());
    return coincideTexto && coincideCategoria && coincideAnio;
  });
}

// ---- Favoritos (por usuario autenticado) ----
function claveFavoritos() {
  const s = sesion();
  return s ? 'favs_' + s.correo : 'favs_anon';
}

function obtenerFavoritos() {
  return leer(claveFavoritos(), []);
}

function esFavorito(imdbID) {
  return obtenerFavoritos().some(x => x.imdbID === imdbID);
}

function alternarFavorito(pelicula) {
  const favs = obtenerFavoritos();
  const idx = favs.findIndex(x => x.imdbID === pelicula.imdbID);
  let agregado = false;
  if (idx >= 0) {
    favs.splice(idx, 1);
  } else {
    favs.push({
      imdbID: pelicula.imdbID,
      Title: pelicula.Title,
      Year: pelicula.Year,
      Genre: pelicula.Genre || 'Película',
      Poster: pelicula.Poster
    });
    agregado = true;
  }
  guardar(claveFavoritos(), favs);
  return agregado;
}

function eliminarFavorito(imdbID) {
  guardar(claveFavoritos(), obtenerFavoritos().filter(x => x.imdbID !== imdbID));
}

function vaciarFavoritos() {
  guardar(claveFavoritos(), []);
}

// ---- Reseñas y tickets ----
function resenar(peli, titulo, estrellas, texto) {
  const s = sesion();
  if (!s) return;
  guardar('resenas', [
    ...leer('resenas'),
    { id: Date.now(), peli, titulo, autor: s.nombre, estrellas, texto, fecha: hoy(), oculta: false }
  ]);
}

function abrirTicket(asunto) {
  const s = sesion();
  if (!s) return;
  guardar('tickets', [
    ...leer('tickets'),
    { id: Date.now(), de: s.nombre, correo: s.correo, asunto, fecha: hoy(), estado: 'abierto' }
  ]);
}

function resolverTicket(id) {
  guardar('tickets', leer('tickets').map(t => (t.id == id ? { ...t, estado: 'resuelto' } : t)));
}

function alternarOcultaResena(id) {
  guardar('resenas', leer('resenas').map(r => (r.id == id ? { ...r, oculta: !r.oculta } : r)));
}

function eliminarResena(id) {
  guardar('resenas', leer('resenas').filter(r => r.id != id));
}
