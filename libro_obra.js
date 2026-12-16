/* =====================================================================================================================
   LIBRO DE OBRA para el ETR Visor movil (modulo aparte; se engancha con UNA llamada: LibroObra.abrir(...)).
   - Sin librerias externas. JS clasico (ES5 + Promise) para que corra en cualquier WebView de Android.
   - Parte PURA (sin pantalla; se prueba con node): modelo, leer/serializar .etrlibro, ZIP "store", construirXlsx, htmlImpresion.
   - Parte de PANTALLA (necesita DOM): abrir(), croquis a dedo/lapiz, fotos reducidas, guardado local, exportar, imprimir.
   Ver LEEME.md de esta carpeta (como cargarlo y como lo conecta el coordinador a index.html).
   ===================================================================================================================== */
(function (global) {
  'use strict';

  var VERSION_FORMATO = 1;
  var CAMPOS_OBRA = [
    ['obra', 'Obra'], ['entidad', 'Entidad contratante'], ['contratista', 'Contratista'], ['fiscalizador', 'Fiscalizador'],
    ['ubicacion', 'Ubicación'], ['contrato', 'N.º de contrato'], ['plazo', 'Plazo'], ['equipo', 'Equipo técnico'],
    ['monto', 'Monto del contrato'], ['fechaContrato', 'Fecha de suscripción del contrato'], ['fechaInicio', 'Fecha de inicio del contrato']
  ];
  var DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  // ---- Clima por franja (mañana / tarde / noche): se marca tocando; B/R/M = Bueno / Regular / Malo para trabajar
  var FRANJAS = [['M', 'Ma\u00f1ana', '\uD83C\uDF05'], ['T', 'Tarde', '\u2600'], ['N', 'Noche', '\uD83C\uDF19']];
  var CONDICIONES = [['Soleado', '\u2600'], ['Nublado', '\u26C5'], ['Lluvia ligera', '\uD83C\uDF26'], ['Lluvia fuerte', '\uD83C\uDF27'], ['Tormenta', '\u26C8']];
  var BRM = [['B', 'Bueno'], ['R', 'Regular'], ['M', 'Malo']];
  var MOTIVOS = [['lluvia', 'Lluvia'], ['feriado', 'Feriado'], ['paro', 'Paro'], ['materiales', 'Falta de materiales'], ['orden', 'Orden del fiscalizador'], ['otro', 'Otro']];
  function sinTildesMin(t) { return quitarTildes(t).toLowerCase(); }
  function esLluvia(t) { return /lluvia|llovizna|tormenta|aguacero|chubasco/.test(sinTildesMin(t)); }
  function iconoCondicion(t) { for (var i = 0; i < CONDICIONES.length; i++) if (CONDICIONES[i][0].toLowerCase() === txt(t).trim().toLowerCase()) return CONDICIONES[i][1]; return esLluvia(t) ? '\uD83C\uDF27' : ''; }
  function climaDe(h, k) {
    var v = txt(h['clima' + k]).trim();
    if (!v && !txt(h.climaM).trim() && !txt(h.climaT).trim() && !txt(h.climaN).trim()) v = txt(h.clima).trim();   // libros hechos antes de las 3 franjas
    return v;
  }
  function brmDe(h, k) { return txt(h['brm' + k]).trim().toUpperCase(); }
  function textoFranja(h, k, conIcono) {
    var c = climaDe(h, k), b = brmDe(h, k), t = c;
    if (conIcono && c) { var ic = iconoCondicion(c); if (ic) t = ic + ' ' + c; }
    for (var i = 0; i < BRM.length; i++) if (BRM[i][0] === b) t += (t ? ' ' : '') + '(' + BRM[i][1] + ')';
    return t;
  }
  function motivoTexto(h) {
    for (var i = 0; i < MOTIVOS.length; i++) if (MOTIVOS[i][0] === h.motivoNo) return MOTIVOS[i][0] === 'otro' && txt(h.motivoTxt).trim() ? txt(h.motivoTxt).trim() : MOTIVOS[i][1];
    return '';
  }
  function trabajoTexto(h) {
    if (h.trabajado === 'si') return '\u2714 S\u00ed se trabaj\u00f3';
    if (h.trabajado === 'no') return '\u2718 No se trabaj\u00f3' + (motivoTexto(h) ? ': ' + motivoTexto(h) : '');
    return '';
  }
  function visitaTexto(h) { return h.visita === 'si' ? '\u2714 S\u00ed hubo visita de la fiscalizaci\u00f3n' : h.visita === 'no' ? 'No hubo visita' : ''; }
  function numeroDe(v) { var t = txt(v).trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null; }

  // ------------------------------------------------------------------------------------------------ utilidades
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function hoyISO() { var d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function esFechaISO(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var d = new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)));
    return d.getUTCFullYear() === +s.slice(0, 4) && d.getUTCMonth() === +s.slice(5, 7) - 1 && d.getUTCDate() === +s.slice(8, 10);
  }
  function fechaLarga(iso) {
    if (!esFechaISO(iso)) return iso || '';
    var d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)));
    return DIAS[d.getUTCDay()] + ' ' + (+iso.slice(8, 10)) + ' de ' + MESES[+iso.slice(5, 7) - 1] + ' de ' + iso.slice(0, 4);
  }
  function fechaCorta(iso) { return esFechaISO(iso) ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : (iso || ''); }
  function txt(v) { return v === null || v === undefined ? '' : String(v); }
  function idAzar() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
  function ahoraISO() { return new Date().toISOString(); }

  function utf8(s) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s);
    var u = unescape(encodeURIComponent(s)), a = new Uint8Array(u.length);
    for (var i = 0; i < u.length; i++) a[i] = u.charCodeAt(i);
    return a;
  }
  function deUtf8(bytes) {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(bytes);
    var s = ''; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(s));
  }
  function b64ABytes(b64) {
    if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
    var bin = atob(b64), a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return a;
  }
  function bytesAB64(bytes) {
    if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
    var s = '', paso = 0x8000;
    for (var i = 0; i < bytes.length; i += paso) s += String.fromCharCode.apply(null, bytes.subarray(i, i + paso));
    return btoa(s);
  }
  function xmlEsc(s) {
    return txt(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function htmlEsc(s) { return xmlEsc(s).replace(/'/g, '&#39;'); }
  function nombreSeguro(s, def) {
    var t = txt(s).replace(/[\\\/:*?"<>|\u0000-\u001F]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (t.length > 60) t = t.slice(0, 60).trim();
    return t || def || 'libro';
  }

  // ------------------------------------------------------------------------------------------------ imagenes (data URL)
  // Una imagen del libro se guarda como {d:'data:image/png;base64,...', w:ancho, h:alto}
  function partesDataUrl(d) {
    var m = /^data:(image\/(?:png|jpeg|jpg));base64,([A-Za-z0-9+\/=\s]+)$/.exec(txt(d));
    if (!m) return null;
    var mime = m[1] === 'image/jpg' ? 'image/jpeg' : m[1];
    return { mime: mime, ext: mime === 'image/png' ? 'png' : 'jpg', bytes: b64ABytes(m[2].replace(/\s+/g, '')) };
  }
  function medidaImagen(bytes, mime) {
    try {
      if (mime === 'image/png' && bytes.length > 24) {
        return { w: ((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0, h: ((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0 };
      }
      if (mime === 'image/jpeg') {
        var i = 2;
        while (i + 9 < bytes.length) {
          if (bytes[i] !== 0xFF) { i++; continue; }
          var mk = bytes[i + 1];
          if (mk >= 0xC0 && mk <= 0xCF && mk !== 0xC4 && mk !== 0xC8 && mk !== 0xCC)
            return { h: (bytes[i + 5] << 8) | bytes[i + 6], w: (bytes[i + 7] << 8) | bytes[i + 8] };
          i += 2 + ((bytes[i + 2] << 8) | bytes[i + 3]);
        }
      }
    } catch (e) { /* sin medida */ }
    return null;
  }
  // Devuelve {mime, ext, bytes, w, h} o null si la imagen no sirve
  function imagenLista(rec) {
    if (!rec || !rec.d) return null;
    var p = partesDataUrl(rec.d);
    if (!p || p.bytes.length < 24) return null;
    var med = medidaImagen(p.bytes, p.mime) || { w: rec.w || 0, h: rec.h || 0 };
    if (!med.w || !med.h) return null;
    return { mime: p.mime, ext: p.ext, bytes: p.bytes, w: med.w, h: med.h };
  }
  function ajustar(w, h, maxW, maxH) {
    var f = Math.min(maxW / w, maxH / h, 1);
    return { w: Math.max(1, Math.round(w * f)), h: Math.max(1, Math.round(h * f)) };
  }

  // ------------------------------------------------------------------------------------------------ ZIP "store" (sin comprimir)
  var _crcT = null;
  function crc32(bytes) {
    if (!_crcT) { _crcT = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); _crcT[n] = c >>> 0; } }
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) crc = _crcT[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  // archivos: [{name:'a/b.xml', data:Uint8Array}] -> Uint8Array del .zip
  function crearZip(archivos) {
    var ahora = new Date();
    var hora = (ahora.getHours() << 11) | (ahora.getMinutes() << 5) | (ahora.getSeconds() >> 1);
    var fecha = (((ahora.getFullYear() - 1980) & 0x7F) << 9) | ((ahora.getMonth() + 1) << 5) | ahora.getDate();
    var nombres = archivos.map(function (a) { return utf8(a.name); });
    var total = 22, i;
    for (i = 0; i < archivos.length; i++) total += 30 + nombres[i].length + archivos[i].data.length + 46 + nombres[i].length;
    var out = new Uint8Array(total), dv = new DataView(out.buffer), pos = 0, offs = [], crcs = [];
    for (i = 0; i < archivos.length; i++) {
      var d = archivos[i].data, crc = crc32(d); crcs.push(crc); offs.push(pos);
      dv.setUint32(pos, 0x04034b50, true); dv.setUint16(pos + 4, 20, true); dv.setUint16(pos + 6, 0x0800, true); dv.setUint16(pos + 8, 0, true);
      dv.setUint16(pos + 10, hora, true); dv.setUint16(pos + 12, fecha, true); dv.setUint32(pos + 14, crc, true);
      dv.setUint32(pos + 18, d.length, true); dv.setUint32(pos + 22, d.length, true); dv.setUint16(pos + 26, nombres[i].length, true); dv.setUint16(pos + 28, 0, true);
      out.set(nombres[i], pos + 30); out.set(d, pos + 30 + nombres[i].length);
      pos += 30 + nombres[i].length + d.length;
    }
    var iniCD = pos;
    for (i = 0; i < archivos.length; i++) {
      var dl = archivos[i].data.length;
      dv.setUint32(pos, 0x02014b50, true); dv.setUint16(pos + 4, 20, true); dv.setUint16(pos + 6, 20, true); dv.setUint16(pos + 8, 0x0800, true);
      dv.setUint16(pos + 10, 0, true); dv.setUint16(pos + 12, hora, true); dv.setUint16(pos + 14, fecha, true); dv.setUint32(pos + 16, crcs[i], true);
      dv.setUint32(pos + 20, dl, true); dv.setUint32(pos + 24, dl, true); dv.setUint16(pos + 28, nombres[i].length, true);
      dv.setUint16(pos + 30, 0, true); dv.setUint16(pos + 32, 0, true); dv.setUint16(pos + 34, 0, true); dv.setUint16(pos + 36, 0, true);
      dv.setUint32(pos + 38, 0, true); dv.setUint32(pos + 42, offs[i], true);
      out.set(nombres[i], pos + 46); pos += 46 + nombres[i].length;
    }
    dv.setUint32(pos, 0x06054b50, true); dv.setUint16(pos + 4, 0, true); dv.setUint16(pos + 6, 0, true);
    dv.setUint16(pos + 8, archivos.length, true); dv.setUint16(pos + 10, archivos.length, true);
    dv.setUint32(pos + 12, pos - iniCD, true); dv.setUint32(pos + 16, iniCD, true); dv.setUint16(pos + 20, 0, true);
    return out;
  }
  // Lector minimo (solo "store"): lo usan las pruebas y el control del propio .xlsx. -> {nombre: Uint8Array}
  function leerZip(bytes) {
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), i, res = {};
    for (i = bytes.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) break;
    if (i < 0) throw new Error('No es un .zip');
    var n = dv.getUint16(i + 10, true), pos = dv.getUint32(i + 16, true);
    for (var k = 0; k < n; k++) {
      if (dv.getUint32(pos, true) !== 0x02014b50) throw new Error('Directorio zip danado');
      var metodo = dv.getUint16(pos + 10, true), crc = dv.getUint32(pos + 16, true), tam = dv.getUint32(pos + 24, true);
      var ln = dv.getUint16(pos + 28, true), le = dv.getUint16(pos + 30, true), lc = dv.getUint16(pos + 32, true), off = dv.getUint32(pos + 42, true);
      var nombre = deUtf8(bytes.subarray(pos + 46, pos + 46 + ln));
      if (metodo !== 0) throw new Error('Solo se leen zip sin comprimir: ' + nombre);
      var ini = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
      var dato = bytes.subarray(ini, ini + tam);
      if (crc32(dato) !== crc) throw new Error('CRC distinto en ' + nombre);
      res[nombre] = dato; pos += 46 + ln + le + lc;
    }
    return res;
  }

  // ------------------------------------------------------------------------------------------------ modelo del libro
  // ---- Listas de EQUIPO y PERSONAL de la obra (las manda el programa; la persona puede agregar, quitar y renombrar)
  function quitarTildes(t) { t = txt(t); try { return t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { return t; } }
  function claveDe(nombre) { return quitarTildes(nombre).toLowerCase().replace(/\s+/g, ' ').trim(); }
  var TIPOS = { equipo: { lista: 'equipos', pref: 'e:', fila: 'equipo' }, personal: { lista: 'personal', pref: 'p:', fila: 'personalLista' } };   // «personal» de la hoja es el texto libre; las filas van en «personalLista»
  function listaPaquete(arr) {
    var r = [], vistos = {};
    (Array.isArray(arr) ? arr : []).forEach(function (x) {
      if (!x) return;
      var n = (typeof x === 'string' ? x : txt(x.nombre)).trim(); if (!n) return;
      var k = claveDe(n); if (vistos[k]) return; vistos[k] = 1;
      r.push({ clave: k, nombre: n, cargo: typeof x === 'string' ? '' : txt(x.cargo), unidad: typeof x === 'string' ? '' : txt(x.unidad), cantidad: typeof x === 'string' || x.cantidad === undefined || x.cantidad === null ? '' : txt(x.cantidad) });
    });
    return r;
  }
  // Mete en el libro lo que trae el paquete SIN pisar nada: solo agrega lo que no estaba y no fue quitado por la persona.
  function mezclarListasPaquete(libro, o) {
    libro.equipos = libro.equipos || []; libro.personal = libro.personal || []; libro.quitadas = libro.quitadas || [];
    var n = 0;
    ['equipo', 'personal'].forEach(function (t) {
      var T = TIPOS[t], master = libro[T.lista];
      ((o && o[T.lista]) || []).forEach(function (it) {
        var ya = master.some(function (m) { return m.clave === it.clave; });
        if (ya || libro.quitadas.indexOf(T.pref + it.clave) >= 0) return;
        master.push({ id: idAzar(), clave: it.clave, nombre: it.nombre, cargo: it.cargo, unidad: it.unidad, cantidad: it.cantidad }); n++;
      });
    });
    return n;
  }
  function filaDe(m) { return { ref: m.id, nombre: m.nombre, cargo: txt(m.cargo), unidad: txt(m.unidad), usado: false, num: '', cant: '', nota: '', oculto: false, hoy: false, renombrado: false }; }
  function filaConDato(f) { return !!(f && (f.usado || txt(f.cant).trim() || txt(f.nota).trim() || txt(f.num).trim())); }
  function filaCuenta(f) { return !!(f && !f.oculto && filaConDato(f)); }
  // Deja la hoja con una fila por cada item de la lista de la obra (sin marcar). Lo marcado/escrito nunca se pierde.
  function sincronizarHoja(libro, hoja) {
    ['equipo', 'personal'].forEach(function (t) {
      var K = TIPOS[t].fila, master = libro[TIPOS[t].lista] || [], filas = hoja[K] || (hoja[K] = []), porRef = {}, ids = {};
      filas.forEach(function (f) { if (f.ref) porRef[f.ref] = f; });
      master.forEach(function (m) {
        ids[m.id] = 1; var f = porRef[m.id];
        if (!f) filas.push(filaDe(m)); else { if (!f.renombrado) f.nombre = m.nombre; f.cargo = txt(m.cargo); f.unidad = txt(m.unidad); }
      });
      hoja[K] = filas.filter(function (f) {
        if (!f.ref || ids[f.ref]) return true;
        if (filaConDato(f)) { f.ref = ''; f.hoy = true; return true; }   // lo quitaron de la obra pero ese dia tiene datos: queda solo ese dia
        return false;
      });
    });
    return hoja;
  }
  // alcance: 'hoy' (solo esa hoja) u 'obra' (toda la obra). Devuelve la fila agregada de esa hoja.
  function agregarFila(libro, hoja, t, nombre, extra, alcance) {
    nombre = txt(nombre).trim(); if (!nombre) return null; extra = extra || {};
    var T = TIPOS[t];
    if (alcance === 'obra') {
      var m = { id: idAzar(), clave: claveDe(nombre), nombre: nombre, cargo: txt(extra.cargo), unidad: txt(extra.unidad), cantidad: '' };
      libro[T.lista].push(m);
      var q = libro.quitadas.indexOf(T.pref + m.clave); if (q >= 0) libro.quitadas.splice(q, 1);
      libro.hojas.forEach(function (hh) { sincronizarHoja(libro, hh); });
      if (libro.hojas.indexOf(hoja) < 0) sincronizarHoja(libro, hoja);
      return hoja[T.fila].filter(function (f) { return f.ref === m.id; })[0];
    }
    var f = filaDe({ id: '', nombre: nombre, cargo: extra.cargo, unidad: extra.unidad }); f.hoy = true; hoja[T.fila].push(f); return f;
  }
  function quitarFila(libro, hoja, t, fila, alcance) {
    var T = TIPOS[t];
    if (!fila.ref) { hoja[T.fila] = hoja[T.fila].filter(function (f) { return f !== fila; }); return; }   // era solo de ese dia
    if (alcance === 'obra') {
      var m = libro[T.lista].filter(function (x) { return x.id === fila.ref; })[0];
      libro[T.lista] = libro[T.lista].filter(function (x) { return x.id !== fila.ref; });
      if (m && m.clave && libro.quitadas.indexOf(T.pref + m.clave) < 0) libro.quitadas.push(T.pref + m.clave);   // para que un paquete nuevo no la vuelva a poner
      hoja[T.fila] = hoja[T.fila].filter(function (f) { return f !== fila; });
      libro.hojas.forEach(function (hh) { sincronizarHoja(libro, hh); });
      return;
    }
    fila.oculto = true; fila.usado = false; fila.cant = ''; fila.nota = '';
  }
  function renombrarFila(libro, hoja, t, fila, nuevo, alcance) {
    nuevo = txt(nuevo).trim(); if (!nuevo) return;
    if (fila.ref && alcance === 'obra') {
      libro[TIPOS[t].lista].forEach(function (m) { if (m.id === fila.ref) m.nombre = nuevo; });
      libro.hojas.forEach(function (hh) { sincronizarHoja(libro, hh); });
      fila.nombre = nuevo; fila.renombrado = false;
    } else { fila.nombre = nuevo; fila.renombrado = true; }
  }
  function filasConDato(hoja, t) { return ((hoja && hoja[TIPOS[t].fila]) || []).filter(filaCuenta); }

  function nuevoLibro(obra, autor) {
    var o = obra && obra.campos ? obra : normalizarDatosObra(obra);   // acepta los datos ya normalizados
    var libro = {
      formato: 'etrlibro', version: VERSION_FORMATO, id: idAzar(), creado: ahoraISO(), actualizado: ahoraISO(),
      cod: o.cod, obra: o.campos, autor: { nombre: txt(autor && autor.nombre), frente: txt(autor && autor.frente) }, equipos: [], personal: [], quitadas: [], programa: o.programa || [], hojas: []
    };
    mezclarListasPaquete(libro, o);
    return libro;
  }
  function hojaVacia(fecha) {
    return {
      fecha: fecha, clima: '', climaM: '', climaT: '', climaN: '', brmM: '', brmT: '', brmN: '',
      trabajado: '', motivoNo: '', motivoTxt: '', horasPerdidas: '', notaClima: '', visita: '',
      personal: '', descripcion: '', observaciones: '', ordenes: '', croquis: null, fotos: [],
      equipo: [], personalLista: [], rubrosDia: [], firmas: { contratista: null, fiscalizador: null }, actualizado: ahoraISO()
    };
  }
  // ---- Rubros del cronograma programados esa fecha (el paquete trae libroObra.programa)
  function listaPrograma(arr) {
    return (Array.isArray(arr) ? arr : []).filter(function (x) { return x && txt(x.nombre).trim() && esFechaISO(txt(x.desde)) && esFechaISO(txt(x.hasta)); })
      .map(function (x) { return { item: txt(x.item), nombre: txt(x.nombre).trim(), unidad: txt(x.unidad), desde: txt(x.desde), hasta: txt(x.hasta) }; });
  }
  function rubrosProgramados(libro, fecha) {
    return (libro.programa || []).filter(function (x) { return x.desde <= fecha && fecha <= x.hasta; });
  }
  function claveRubro(x) { return claveDe((x.item ? x.item + ' ' : '') + x.nombre); }
  function sincronizarRubros(libro, hoja) {
    hoja.rubrosDia = hoja.rubrosDia || [];
    var prog = rubrosProgramados(libro, hoja.fecha), vistos = {};
    hoja.rubrosDia.forEach(function (r) { vistos[r.clave] = r; });
    prog.forEach(function (x) { var k = claveRubro(x); if (!vistos[k]) { var r = { clave: k, item: x.item, nombre: x.nombre, unidad: x.unidad, trabajado: false, avance: '' }; hoja.rubrosDia.push(r); vistos[k] = r; } });
    var vivos = {}; prog.forEach(function (x) { vivos[claveRubro(x)] = 1; });
    hoja.rubrosDia = hoja.rubrosDia.filter(function (r) { return vivos[r.clave] || r.trabajado || txt(r.avance).trim(); });
    return hoja;
  }
  // «Copiar del dia anterior»: crea el dia con el mismo personal, equipo, clima y si se trabajo; NO copia firmas, fotos, croquis ni los textos del dia.
  function copiarDelAnterior(libro, nueva) {
    var previas = ordenarHojas(libro.hojas).filter(function (x) { return x.fecha < nueva.fecha && x !== nueva; });
    if (!previas.length) return null;
    var p = previas[previas.length - 1];
    ['climaM', 'climaT', 'climaN', 'brmM', 'brmT', 'brmN'].forEach(function (k) { nueva[k] = txt(p[k]); });
    if (!txt(p.climaM) && !txt(p.climaT) && !txt(p.climaN)) { nueva.climaM = nueva.climaT = nueva.climaN = txt(p.clima); }
    nueva.trabajado = p.trabajado === 'si' ? 'si' : ''; nueva.personal = txt(p.personal);
    sincronizarHoja(libro, nueva);
    ['equipo', 'personalLista'].forEach(function (K) {
      (p[K] || []).forEach(function (f) {
        var d = f.ref ? (nueva[K].filter(function (x) { return x.ref === f.ref; })[0]) : null;
        if (!d && f.ref) return;                                   // ya no esta en la lista de la obra
        if (!d) { if (!f.usado || f.oculto) return; d = filaDe({ id: '', nombre: f.nombre, cargo: f.cargo, unidad: f.unidad }); d.hoy = true; nueva[K].push(d); }
        d.usado = !!f.usado; d.num = txt(f.num); d.cant = txt(f.cant); d.oculto = !!f.oculto; if (f.renombrado) { d.nombre = f.nombre; d.renombrado = true; }
      });
    });
    return p.fecha;
  }
  // Acepta (a) la seccion «libroObra» del paquete .etrapu, (b) el proyecto completo del paquete (usa datos.*), (c) nada.
  function normalizarDatosObra(d) {
    d = d || {};
    var lo = d.libroObra || (d.obra !== undefined && typeof d.obra === 'string' ? d : null);
    var campos = {}, i;
    var listas = { equipos: [], personal: [], programa: [] };
    for (i = 0; i < CAMPOS_OBRA.length; i++) campos[CAMPOS_OBRA[i][0]] = '';
    var cod = txt(d.cod);
    if (lo) {
      for (i = 0; i < CAMPOS_OBRA.length; i++) campos[CAMPOS_OBRA[i][0]] = txt(lo[CAMPOS_OBRA[i][0]]);
      cod = txt(lo.cod || d.cod);
      listas.equipos = listaPaquete(lo.equipos); listas.personal = listaPaquete(lo.personal); listas.programa = listaPrograma(lo.programa);
    } else if (d.datos) {
      campos.obra = txt(d.datos.proyecto || d.nombre); campos.entidad = txt(d.datos.institucion || d.cliente);
      campos.contratista = txt(d.datos.oferente); campos.ubicacion = txt(d.datos.ubicacion); campos.plazo = txt(d.datos.plazo);
    } else if (d.nombre) { campos.obra = txt(d.nombre); campos.entidad = txt(d.cliente); }
    return { cod: cod, campos: campos, equipos: listas.equipos, personal: listas.personal, programa: listas.programa };
  }
  function hojaTieneContenido(h) {
    if (!h) return false;
    return !!(txt(h.descripcion).trim() || txt(h.observaciones).trim() || txt(h.ordenes).trim() || txt(h.personal).trim() || txt(h.clima).trim() ||
      txt(h.climaM).trim() || txt(h.climaT).trim() || txt(h.climaN).trim() || txt(h.brmM) || txt(h.brmT) || txt(h.brmN) || h.trabajado || h.visita || txt(h.horasPerdidas).trim() ||
      (h.croquis && h.croquis.d) || (h.fotos && h.fotos.length) || (h.firmas && (h.firmas.contratista || h.firmas.fiscalizador)) ||
      filasConDato(h, 'equipo').length || filasConDato(h, 'personal').length || (h.rubrosDia || []).some(function (r) { return r.trabajado || txt(r.avance).trim(); }));
  }
  function ordenarHojas(hojas, fechas) {
    var r = (hojas || []).filter(function (h) { return h && esFechaISO(h.fecha) && (!fechas || fechas.indexOf(h.fecha) >= 0); });
    r.sort(function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0; });
    return r;
  }
  function buscarHoja(libro, fecha) {
    for (var i = 0; i < libro.hojas.length; i++) if (libro.hojas[i].fecha === fecha) return libro.hojas[i];
    return null;
  }
  // Lee y VALIDA un .etrlibro (texto JSON). Devuelve {libro, avisos[]}. Lanza Error si no es un libro.
  function leerEtrLibro(texto) {
    var o = typeof texto === 'string' ? JSON.parse(texto.replace(/^﻿/, '')) : texto, avisos = [];
    if (!o || o.formato !== 'etrlibro') throw new Error('Este archivo no es un libro de obra (.etrlibro).');
    if (typeof o.version === 'number' && o.version > VERSION_FORMATO) avisos.push('El libro viene de una versión más nueva; se leen solo los datos conocidos.');
    var libro = {
      formato: 'etrlibro', version: VERSION_FORMATO, id: txt(o.id) || idAzar(), creado: txt(o.creado), actualizado: txt(o.actualizado), cod: txt(o.cod),
      obra: {}, autor: { nombre: txt(o.autor && o.autor.nombre), frente: txt(o.autor && o.autor.frente) }, equipos: [], personal: [],
      quitadas: (Array.isArray(o.quitadas) ? o.quitadas : []).map(txt), programa: listaPrograma(o.programa), hojas: []
    };
    ['equipos', 'personal'].forEach(function (k) {
      (Array.isArray(o[k]) ? o[k] : []).forEach(function (m) {
        if (!m || !txt(m.nombre).trim()) return;
        libro[k].push({ id: txt(m.id) || idAzar(), clave: txt(m.clave) || claveDe(m.nombre), nombre: txt(m.nombre), cargo: txt(m.cargo), unidad: txt(m.unidad), cantidad: txt(m.cantidad) });
      });
    });
    for (var i = 0; i < CAMPOS_OBRA.length; i++) libro.obra[CAMPOS_OBRA[i][0]] = txt(o.obra && o.obra[CAMPOS_OBRA[i][0]]);
    var vistas = {};
    (Array.isArray(o.hojas) ? o.hojas : []).forEach(function (h) {
      if (!h || !esFechaISO(h.fecha)) { avisos.push('Se ignoró una hoja con fecha no válida.'); return; }
      var limpia = hojaVacia(h.fecha);
      limpia.clima = txt(h.clima); limpia.personal = txt(h.personal); limpia.descripcion = txt(h.descripcion); limpia.observaciones = txt(h.observaciones); limpia.ordenes = txt(h.ordenes);
      ['climaM', 'climaT', 'climaN', 'brmM', 'brmT', 'brmN', 'motivoNo', 'motivoTxt', 'horasPerdidas', 'notaClima'].forEach(function (k) { limpia[k] = txt(h[k]); });
      limpia.trabajado = h.trabajado === 'si' || h.trabajado === 'no' ? h.trabajado : ''; limpia.visita = h.visita === 'si' || h.visita === 'no' ? h.visita : '';
      if (h.sinTrabajo && !limpia.trabajado) { limpia.trabajado = 'no'; limpia.motivoNo = limpia.motivoNo || 'lluvia'; }   // version anterior: «no se pudo trabajar por el clima»
      if (!limpia.climaM && !limpia.climaT && !limpia.climaN && limpia.clima) limpia.climaM = limpia.climaT = limpia.climaN = limpia.clima;   // un solo clima de antes: se pone en las 3 franjas
      limpia.rubrosDia = (Array.isArray(h.rubrosDia) ? h.rubrosDia : []).filter(function (r) { return r && txt(r.nombre).trim(); }).map(function (r) { return { clave: txt(r.clave) || claveDe(txt(r.item) + ' ' + txt(r.nombre)), item: txt(r.item), nombre: txt(r.nombre), unidad: txt(r.unidad), trabajado: !!r.trabajado, avance: txt(r.avance) }; });
      limpia.actualizado = txt(h.actualizado);
      ['equipo', 'personalLista'].forEach(function (k) {
        limpia[k] = (Array.isArray(h[k]) ? h[k] : []).filter(function (f) { return f && txt(f.nombre).trim(); }).map(function (f) {
          return { ref: txt(f.ref), nombre: txt(f.nombre), cargo: txt(f.cargo), unidad: txt(f.unidad), usado: !!f.usado, num: txt(f.num), cant: txt(f.cant), nota: txt(f.nota), oculto: !!f.oculto, hoy: !!f.hoy, renombrado: !!f.renombrado };
        });
      });
      limpia.croquis = h.croquis && h.croquis.d ? { d: txt(h.croquis.d), w: +h.croquis.w || 0, h: +h.croquis.h || 0, trazos: Array.isArray(h.croquis.trazos) ? h.croquis.trazos : undefined } : null;
      limpia.fotos = (Array.isArray(h.fotos) ? h.fotos : []).filter(function (f) { return f && f.d; }).map(function (f) { return { d: txt(f.d), w: +f.w || 0, h: +f.h || 0, nombre: txt(f.nombre) }; });
      var fi = h.firmas || {};
      limpia.firmas = { contratista: fi.contratista && fi.contratista.d ? { d: txt(fi.contratista.d), w: +fi.contratista.w || 0, h: +fi.contratista.h || 0 } : null,
        fiscalizador: fi.fiscalizador && fi.fiscalizador.d ? { d: txt(fi.fiscalizador.d), w: +fi.fiscalizador.w || 0, h: +fi.fiscalizador.h || 0 } : null };
      if (vistas[h.fecha] !== undefined) {   // fecha repetida dentro del mismo libro: queda la mas nueva
        avisos.push('La fecha ' + h.fecha + ' estaba repetida; se quedó la hoja más reciente.');
        if (limpia.actualizado >= libro.hojas[vistas[h.fecha]].actualizado) libro.hojas[vistas[h.fecha]] = limpia;
      } else { vistas[h.fecha] = libro.hojas.length; libro.hojas.push(limpia); }
    });
    return { libro: libro, avisos: avisos };
  }
  function serializar(libro) {
    var copia = {}; for (var k in libro) if (Object.prototype.hasOwnProperty.call(libro, k)) copia[k] = libro[k];
    copia.formato = 'etrlibro'; copia.version = VERSION_FORMATO; copia.hojas = ordenarHojas(libro.hojas);
    return JSON.stringify(copia);
  }
  function nombreArchivo(libro, ext, fecha) {
    var base = 'LibroObra_' + nombreSeguro(libro.obra && libro.obra.obra, libro.cod || 'obra').replace(/ /g, '_');
    var quien = nombreSeguro(libro.autor && (libro.autor.frente || libro.autor.nombre), '').replace(/ /g, '_');
    return base + (quien ? '_' + quien : '') + (fecha ? '_' + fecha : '') + '.' + ext;
  }

  // ------------------------------------------------------------------------------------------------ RESUMEN DE CLIMA PARA PRORROGA
  // Apoyo para pedir prorrogas: cuenta, en un rango de fechas, los dias con lluvia por franja, los dias en que no se pudo trabajar y las horas perdidas.
  // OJO: es un apoyo; la prueba formal es el libro de obra firmado.
  function resumenClima(libro, desde, hasta) {
    var hojas = ordenarHojas(libro.hojas).filter(function (h) { return (!desde || h.fecha >= desde) && (!hasta || h.fecha <= hasta); });
    var res = { desde: desde || (hojas[0] && hojas[0].fecha) || '', hasta: hasta || (hojas.length && hojas[hojas.length - 1].fecha) || '', diasRegistrados: hojas.length,
      lluvia: { M: [], T: [], N: [] }, diasConLluvia: [], sinTrabajoClima: [], sinTrabajoOtros: [], horasPerdidas: 0, porMes: {}, porMotivo: {}, detalle: [] };
    hojas.forEach(function (h) {
      var mes = h.fecha.slice(0, 7), m = res.porMes[mes] || (res.porMes[mes] = { lluviaM: 0, lluviaT: 0, lluviaN: 0, diasConLluvia: 0, sinTrabajo: 0, horas: 0 });
      var llueve = false;
      FRANJAS.forEach(function (f) { if (esLluvia(climaDe(h, f[0]))) { res.lluvia[f[0]].push(h.fecha); m['lluvia' + f[0]]++; llueve = true; } });
      if (llueve) { res.diasConLluvia.push(h.fecha); m.diasConLluvia++; }
      var horas = numeroDe(h.horasPerdidas) || 0; res.horasPerdidas += horas; m.horas += horas;
      if (h.trabajado === 'no') {
        var mot = h.motivoNo || 'otro'; res.porMotivo[mot] = (res.porMotivo[mot] || 0) + 1;
        if (mot === 'lluvia') { res.sinTrabajoClima.push(h.fecha); m.sinTrabajo++; } else res.sinTrabajoOtros.push(h.fecha);
      }
      if (llueve || h.trabajado === 'no' || horas) res.detalle.push({ fecha: h.fecha, M: textoFranja(h, 'M'), T: textoFranja(h, 'T'), N: textoFranja(h, 'N'), trabajo: trabajoTexto(h), horas: horas, nota: txt(h.notaClima) });
    });
    return res;
  }
  var AVISO_PRORROGA = 'Este resumen es un APOYO para pedir pr\u00f3rrogas: la prueba formal es el libro de obra firmado.';
  function lienzoResumenClima(libro, res) {
    var L = new Lienzo(), r = cabeceraObra(L, libro);
    r = seccion(L, r, 'RESUMEN DE CLIMA PARA PR\u00d3RROGA \u2014 del ' + fechaCorta(res.desde) + ' al ' + fechaCorta(res.hasta));
    var filas = [['D\u00edas registrados en el libro', res.diasRegistrados], ['D\u00edas con lluvia ' + FRANJAS[0][2] + ' en la ma\u00f1ana', res.lluvia.M.length], ['D\u00edas con lluvia ' + FRANJAS[1][2] + ' en la tarde', res.lluvia.T.length],
      ['D\u00edas con lluvia ' + FRANJAS[2][2] + ' en la noche', res.lluvia.N.length], ['D\u00edas con lluvia en cualquier franja', res.diasConLluvia.length], ['D\u00edas en que NO se pudo trabajar por lluvia', res.sinTrabajoClima.length],
      ['D\u00edas sin trabajo por otros motivos', res.sinTrabajoOtros.length], ['Horas perdidas por clima', Math.round(res.horasPerdidas * 100) / 100]];
    filas.forEach(function (f) { L.caja(r, 0, r, 5, f[0], E.etiqueta); L.caja(r, 6, r, 7, f[1], E.centro); L.alto(r, 20); r++; });
    r = seccion(L, r, 'TOTAL POR MES');
    L.celda(r, 0, 'Mes', E.etiqueta); L.celda(r, 1, 'Lluvia ma\u00f1ana', E.etiqueta); L.celda(r, 2, 'Lluvia tarde', E.etiqueta); L.celda(r, 3, 'Lluvia noche', E.etiqueta); L.celda(r, 4, 'D\u00edas con lluvia', E.etiqueta); L.celda(r, 5, 'D\u00edas sin trabajo (lluvia)', E.etiqueta); L.celda(r, 6, 'Horas perdidas', E.etiqueta); L.celda(r, 7, '', E.etiqueta); L.alto(r, 34); r++;
    Object.keys(res.porMes).sort().forEach(function (k) { var m = res.porMes[k]; L.celda(r, 0, k, E.valor); [m.lluviaM, m.lluviaT, m.lluviaN, m.diasConLluvia, m.sinTrabajo, Math.round(m.horas * 100) / 100].forEach(function (v, i) { L.celda(r, 1 + i, v, E.centro); }); L.celda(r, 7, '', E.valor); r++; });
    r = seccion(L, r, 'FECHAS (d\u00eda por d\u00eda)');
    L.celda(r, 0, 'Fecha', E.etiqueta); L.celda(r, 1, 'Ma\u00f1ana', E.etiqueta); L.celda(r, 2, 'Tarde', E.etiqueta); L.celda(r, 3, 'Noche', E.etiqueta); L.caja(r, 4, r, 5, 'D\u00eda', E.etiqueta); L.celda(r, 6, 'Horas perdidas', E.etiqueta); L.celda(r, 7, 'Nota', E.etiqueta); L.alto(r, 30); r++;
    res.detalle.forEach(function (d) { L.celda(r, 0, fechaCorta(d.fecha), E.valor); L.celda(r, 1, d.M, E.valor); L.celda(r, 2, d.T, E.valor); L.celda(r, 3, d.N, E.valor); L.caja(r, 4, r, 5, d.trabajo, E.valor); L.celda(r, 6, d.horas || '', E.centro); L.celda(r, 7, d.nota, E.valor); L.alto(r, 34); r++; });
    if (!res.detalle.length) { L.caja(r, 0, r, 7, '(no hay d\u00edas con lluvia ni sin trabajo en este rango)', E.valor); r++; }
    r++; L.caja(r, 0, r, 7, AVISO_PRORROGA, E.bloque); L.alto(r, 34);
    return L;
  }
  function htmlResumenClima(libro, res) {
    var o = libro.obra || {};
    var t = ['<section class="lo-pag"><h1>RESUMEN DE CLIMA PARA PR\u00d3RROGA</h1><p>' + htmlEsc(o.obra) + ' \u2014 del ' + fechaCorta(res.desde) + ' al ' + fechaCorta(res.hasta) + '</p><table class="lo-uso-tabla">'];
    [['D\u00edas registrados', res.diasRegistrados], ['D\u00edas con lluvia en la ma\u00f1ana', res.lluvia.M.length], ['D\u00edas con lluvia en la tarde', res.lluvia.T.length], ['D\u00edas con lluvia en la noche', res.lluvia.N.length],
      ['D\u00edas con lluvia (cualquier franja)', res.diasConLluvia.length], ['D\u00edas en que NO se pudo trabajar por lluvia', res.sinTrabajoClima.length], ['D\u00edas sin trabajo por otros motivos', res.sinTrabajoOtros.length], ['Horas perdidas por clima', Math.round(res.horasPerdidas * 100) / 100]]
      .forEach(function (f) { t.push('<tr><th>' + htmlEsc(f[0]) + '</th><td>' + htmlEsc(f[1]) + '</td></tr>'); });
    t.push('</table><h2>Total por mes</h2><table class="lo-uso-tabla"><tr><th>Mes</th><th>Lluvia ma\u00f1ana</th><th>Lluvia tarde</th><th>Lluvia noche</th><th>D\u00edas con lluvia</th><th>Sin trabajo (lluvia)</th><th>Horas perdidas</th></tr>');
    Object.keys(res.porMes).sort().forEach(function (k) { var m = res.porMes[k]; t.push('<tr><td>' + k + '</td><td>' + m.lluviaM + '</td><td>' + m.lluviaT + '</td><td>' + m.lluviaN + '</td><td>' + m.diasConLluvia + '</td><td>' + m.sinTrabajo + '</td><td>' + Math.round(m.horas * 100) / 100 + '</td></tr>'); });
    t.push('</table><h2>Fechas</h2><table class="lo-uso-tabla"><tr><th>Fecha</th><th>Ma\u00f1ana</th><th>Tarde</th><th>Noche</th><th>D\u00eda</th><th>Horas</th><th>Nota</th></tr>');
    res.detalle.forEach(function (d) { t.push('<tr><td>' + fechaCorta(d.fecha) + '</td><td>' + htmlEsc(d.M) + '</td><td>' + htmlEsc(d.T) + '</td><td>' + htmlEsc(d.N) + '</td><td>' + htmlEsc(d.trabajo) + '</td><td>' + (d.horas || '') + '</td><td>' + htmlEsc(d.nota) + '</td></tr>'); });
    t.push('</table><p><i>' + htmlEsc(AVISO_PRORROGA) + '</i></p></section>'); return t.join('');
  }

  // ------------------------------------------------------------------------------------------------ FRASES RAPIDAS (descripcion y observaciones)
  var FRASES_BASE = ['Sin novedad', 'Se recibi\u00f3 material', 'Visita de fiscalizaci\u00f3n', 'Se fundi\u00f3 hormig\u00f3n', 'Se suspendi\u00f3 por lluvia', 'Se instal\u00f3 tuber\u00eda', 'Prueba hidrost\u00e1tica', 'Se retir\u00f3 escombro',
    'Se excav\u00f3 zanja', 'Se compact\u00f3 el relleno', 'Replanteo topogr\u00e1fico', 'Se arm\u00f3 acero de refuerzo', 'Se coloc\u00f3 encofrado', 'Limpieza de la obra'];
  function frasesNuevo() { return { lista: FRASES_BASE.map(function (t, i) { return { t: t, n: 0, o: i, propia: false }; }), quitadas: [] }; }
  function frasesLimpiar(e) {
    var r = frasesNuevo(); if (!e || !Array.isArray(e.lista)) return r;
    r.quitadas = Array.isArray(e.quitadas) ? e.quitadas.map(txt) : [];
    var por = {}; e.lista.forEach(function (x) { if (x && txt(x.t).trim()) por[claveDe(x.t)] = { t: txt(x.t).trim(), n: +x.n || 0, o: +x.o || 0, propia: !!x.propia }; });
    r.lista = r.lista.filter(function (b) { return r.quitadas.indexOf(claveDe(b.t)) < 0; }).map(function (b) { var k = claveDe(b.t); if (por[k]) { b.n = por[k].n; delete por[k]; } return b; });
    Object.keys(por).forEach(function (k) { if (r.quitadas.indexOf(k) < 0) r.lista.push(por[k]); });
    return r;
  }
  function frasesOrdenadas(e) { return e.lista.slice().sort(function (a, b) { return (b.n - a.n) || (a.o - b.o); }); }
  function frasesUsar(e, t) { var k = claveDe(t); e.lista.forEach(function (x) { if (claveDe(x.t) === k) x.n++; }); return e; }
  function frasesAgregar(e, t) {
    t = txt(t).trim(); if (!t) return e; var k = claveDe(t);
    e.quitadas = e.quitadas.filter(function (q) { return q !== k; });
    if (!e.lista.some(function (x) { return claveDe(x.t) === k; })) e.lista.push({ t: t, n: 1, o: 1000 + e.lista.length, propia: true });
    return e;
  }
  function frasesQuitar(e, t) { var k = claveDe(t); e.lista = e.lista.filter(function (x) { return claveDe(x.t) !== k; }); if (e.quitadas.indexOf(k) < 0) e.quitadas.push(k); return e; }
  function agregarFraseATexto(actual, frase) { actual = txt(actual); if (actual.trim() && !/\n$/.test(actual)) actual += '\n'; return actual + frase + (/[.!?:]$/.test(frase) ? '' : '.'); }

  // ------------------------------------------------------------------------------------------------ EXCEL (.xlsx en JS puro)
  var PX_FILA = 20;               // alto de una fila normal: 15 pt = 20 px
  var COL_ANCHOS = [18, 13, 13, 13, 18, 13, 13, 13];   // A..H (caracteres)
  var ANCHO_LADO = 400;           // px utiles de A..D y de E..H (131+96*3 = 419)
  var E = { def: 0, titulo: 1, etiqueta: 2, valor: 3, seccion: 4, bloque: 5, pie: 6, centro: 7 };

  function Lienzo() { this.filas = {}; this.merges = []; this.imgs = []; this.maxFila = 0; }
  Lienzo.prototype.celda = function (r, c, v, s) {
    var f = this.filas[r] || (this.filas[r] = { celdas: {}, alto: null });
    f.celdas[c] = { v: v, s: s || 0 }; if (r > this.maxFila) this.maxFila = r;
  };
  Lienzo.prototype.alto = function (r, pt) { var f = this.filas[r] || (this.filas[r] = { celdas: {}, alto: null }); f.alto = pt; if (r > this.maxFila) this.maxFila = r; };
  Lienzo.prototype.caja = function (r1, c1, r2, c2, v, s) {   // celda combinada con el estilo en TODAS sus celdas (para que salga el borde)
    for (var r = r1; r <= r2; r++) for (var c = c1; c <= c2; c++) this.celda(r, c, (r === r1 && c === c1) ? v : '', s);
    if (r2 > r1 || c2 > c1) this.merges.push([r1, c1, r2, c2]);
  };
  Lienzo.prototype.imagen = function (r, c, offX, w, h, img, nombre) { this.imgs.push({ r: r, c: c, offX: offX, w: w, h: h, img: img, nombre: nombre }); if (r + Math.ceil(h / PX_FILA) > this.maxFila) this.maxFila = r + Math.ceil(h / PX_FILA); };

  function lineasDe(texto, porLinea) {
    var n = 0, partes = txt(texto).split(/\r?\n/);
    for (var i = 0; i < partes.length; i++) n += Math.max(1, Math.ceil(partes[i].length / porLinea));
    return n;
  }
  // Parte un texto largo en pedazos de <= maxLineas lineas (una fila de Excel no pasa de 409 pt)
  function pedazos(texto, porLinea, maxLineas) {
    var partes = txt(texto).split(/\r?\n/), res = [], act = [], lin = 0;
    partes.forEach(function (p) {
      var l = Math.max(1, Math.ceil(p.length / porLinea));
      if (lin + l > maxLineas && act.length) { res.push(act.join('\n')); act = []; lin = 0; }
      act.push(p); lin += l;
    });
    res.push(act.join('\n'));
    return res;
  }
  function bloqueTexto(L, r, texto, minLineas) {   // filas combinadas A:H con el texto; devuelve la siguiente fila libre
    var trozos = pedazos(texto, 100, 24);
    for (var i = 0; i < trozos.length; i++) {
      var ln = Math.max(minLineas || 2, lineasDe(trozos[i], 100));
      L.caja(r, 0, r, 7, trozos[i], E.bloque); L.alto(r, Math.min(409, ln * 15 + 4)); r++;
    }
    return r;
  }
  function seccion(L, r, titulo) { L.caja(r, 0, r, 7, titulo, E.seccion); L.alto(r, 20); return r + 1; }

  function cabeceraObra(L, libro) {
    var o = libro.obra || {}, r = 1;
    L.caja(r, 0, r, 7, 'LIBRO DE OBRA', E.titulo); L.alto(r, 30); r++;
    L.celda(r, 0, 'Obra', E.etiqueta); L.caja(r, 1, r, 7, txt(o.obra), E.valor); L.alto(r, 20); r++;
    var pares = [['entidad', 'contratista'], ['fiscalizador', 'ubicacion'], ['contrato', 'plazo'], ['monto', 'fechaContrato'], ['fechaInicio', null]], etiqueta = {};
    CAMPOS_OBRA.forEach(function (p) { etiqueta[p[0]] = p[1]; });
    pares.forEach(function (p) {
      if (!p[1]) { if (!txt(o[p[0]]).trim()) return; L.celda(r, 0, etiqueta[p[0]], E.etiqueta); L.caja(r, 1, r, 7, txt(o[p[0]]), E.valor); L.alto(r, 20); r++; return; }
      if (!txt(o[p[0]]).trim() && !txt(o[p[1]]).trim() && (p[0] === 'monto')) return;   // monto y fecha de suscripcion solo si se conocen
      L.celda(r, 0, etiqueta[p[0]], E.etiqueta); L.caja(r, 1, r, 3, txt(o[p[0]]), E.valor);
      L.celda(r, 4, etiqueta[p[1]], E.etiqueta); L.caja(r, 5, r, 7, txt(o[p[1]]), E.valor);
      L.alto(r, Math.max(20, Math.max(lineasDe(o[p[0]], 38), lineasDe(o[p[1]], 38)) * 15 + 4)); r++;
    });
    L.celda(r, 0, etiqueta.equipo, E.etiqueta); L.caja(r, 1, r, 7, txt(o.equipo), E.valor); L.alto(r, Math.max(20, lineasDe(o.equipo, 100) * 15 + 4)); r++;
    return r;
  }
  function filaFechaYClima(L, r, h, autor) {
    L.celda(r, 0, 'Fecha', E.etiqueta); L.caja(r, 1, r, 3, fechaLarga(h.fecha), E.valor);
    L.celda(r, 4, 'Registrado por', E.etiqueta); L.caja(r, 5, r, 7, [txt(autor && autor.nombre), txt(autor && autor.frente)].filter(Boolean).join(' - '), E.valor); L.alto(r, 20); r++;
    if (h.trabajado || h.visita) {
      L.celda(r, 0, 'D\u00eda', E.etiqueta); L.caja(r, 1, r, 3, trabajoTexto(h), E.valor);
      L.celda(r, 4, 'Visita fiscalizaci\u00f3n', E.etiqueta); L.caja(r, 5, r, 7, visitaTexto(h), E.valor); L.alto(r, 30); r++;
    }
    L.celda(r, 0, 'Clima', E.etiqueta);
    L.caja(r, 1, r, 3, FRANJAS[0][2] + ' ' + FRANJAS[0][1] + ': ' + textoFranja(h, 'M', true), E.valor);
    L.caja(r, 4, r, 5, FRANJAS[1][2] + ' ' + FRANJAS[1][1] + ': ' + textoFranja(h, 'T', true), E.valor);
    L.caja(r, 6, r, 7, FRANJAS[2][2] + ' ' + FRANJAS[2][1] + ': ' + textoFranja(h, 'N', true), E.valor); L.alto(r, 34); r++;
    if (txt(h.horasPerdidas).trim() || txt(h.notaClima).trim()) {
      L.celda(r, 0, 'Horas perdidas por clima', E.etiqueta); L.celda(r, 1, numeroODe(h.horasPerdidas), E.centro); L.caja(r, 2, r, 7, txt(h.notaClima), E.valor); L.alto(r, Math.max(20, lineasDe(h.notaClima, 80) * 15 + 4)); r++;
    }
    if (txt(h.personal).trim()) { L.celda(r, 0, 'Personal: resumen', E.etiqueta); L.caja(r, 1, r, 7, txt(h.personal), E.valor); L.alto(r, Math.max(20, lineasDe(h.personal, 100) * 15 + 4)); r++; }
    return r;
  }
  function filaImagen(L, r, rec, anchoMax, altoMax, col, nombre) {   // pone la imagen y devuelve cuantas filas ocupa
    var im = imagenLista(rec); if (!im) return 0;
    var t = ajustar(im.w, im.h, anchoMax, altoMax);
    L.imagen(r, col, 4, t.w, t.h, im, nombre);
    return Math.ceil(t.h / PX_FILA) + 1;
  }
  function numeroODe(v) { var t = txt(v).trim(); return /^\d+([.,]\d+)?$/.test(t) ? Number(t.replace(',', '.')) : t; }
  // Tabla «Equipo en obra» / «Personal en obra»: solo lo marcado (o con horas/cantidad o con una nota)
  function tablaUso(L, r, titulo, filas, personal) {
    r = seccion(L, r, titulo);
    L.caja(r, 0, r, 2, personal ? 'Persona / cargo' : 'Equipo', E.etiqueta); L.celda(r, 3, 'N.\u00ba', E.etiqueta); L.celda(r, 4, 'Us\u00f3 hoy', E.etiqueta);
    L.celda(r, 5, 'Horas / cant.', E.etiqueta); L.caja(r, 6, r, 7, 'Nota', E.etiqueta); L.alto(r, 30); r++;
    var datos = (filas || []).filter(filaCuenta);
    if (!datos.length) { L.caja(r, 0, r, 7, '(nada marcado este d\u00eda)', E.valor); L.alto(r, 20); return r + 1; }
    datos.forEach(function (f) {
      var nom = personal && f.cargo && claveDe(f.cargo) !== claveDe(f.nombre) ? f.nombre + ' (' + f.cargo + ')' : f.nombre;
      L.caja(r, 0, r, 2, nom, E.valor); L.celda(r, 3, numeroODe(f.usado && !txt(f.num).trim() ? '1' : f.num), E.centro); L.celda(r, 4, f.usado ? '\u2714' : '\u2014', E.centro);
      L.celda(r, 5, numeroODe(f.cant), E.centro); L.caja(r, 6, r, 7, f.nota, E.valor);
      L.alto(r, Math.max(20, Math.max(lineasDe(nom, 40), lineasDe(f.nota, 26)) * 15 + 4)); r++;
    });
    return r;
  }
  function tablaRubros(L, r, h) {
    var ds = (h.rubrosDia || []).filter(function (x) { return x.trabajado || txt(x.avance).trim(); });
    if (!ds.length) return r;
    r = seccion(L, r, 'RUBROS TRABAJADOS (del cronograma)');
    L.caja(r, 0, r, 5, 'Rubro', E.etiqueta); L.caja(r, 6, r, 7, 'Avance aproximado', E.etiqueta); L.alto(r, 20); r++;
    ds.forEach(function (x) { L.caja(r, 0, r, 5, (x.item ? x.item + ' ' : '') + x.nombre, E.valor); L.caja(r, 6, r, 7, txt(x.avance) + (x.unidad && txt(x.avance) ? ' ' + x.unidad : ''), E.valor); L.alto(r, Math.max(20, lineasDe(x.nombre, 70) * 15 + 4)); r++; });
    return r;
  }
  function croquisYFotos(L, r, h) {
    r = seccion(L, r, 'CROQUIS');
    var im = h.croquis ? imagenLista(h.croquis) : null;
    if (im) {
      var n = filaImagen(L, r, h.croquis, 800, 520, 0, 'Croquis ' + h.fecha);
      L.caja(r, 0, r + n - 1, 7, '', E.valor); r += n;
    } else { L.caja(r, 0, r + 11, 7, '', E.valor); r += 12; }   // espacio en blanco para dibujar a mano al imprimir
    var fotos = (h.fotos || []).filter(function (f) { return imagenLista(f); });
    if (fotos.length) {
      r = seccion(L, r, 'FOTOS');
      for (var i = 0; i < fotos.length; i += 2) {
        var a = filaImagen(L, r, fotos[i], ANCHO_LADO - 8, 380, 0, 'Foto ' + (i + 1));
        var b = i + 1 < fotos.length ? filaImagen(L, r, fotos[i + 1], ANCHO_LADO - 8, 380, 4, 'Foto ' + (i + 2)) : 0;
        r += Math.max(a, b);
      }
    }
    return r;
  }
  function firmas(L, r, h, nombres) {
    r = seccion(L, r, 'FIRMAS');
    var f = h.firmas || {};
    var a = f.contratista ? filaImagen(L, r, f.contratista, ANCHO_LADO - 8, 110, 0, 'Firma contratista') : 0;
    var b = f.fiscalizador ? filaImagen(L, r, f.fiscalizador, ANCHO_LADO - 8, 110, 4, 'Firma fiscalizador') : 0;
    var n = Math.max(a, b, 6);
    for (var i = 0; i < n; i++) L.alto(r + i, 20);
    r += n;
    L.caja(r, 0, r, 3, 'Residente / Contratista' + (nombres.contratista ? ': ' + nombres.contratista : ''), E.pie);
    L.caja(r, 4, r, 7, 'Fiscalización' + (nombres.fiscalizador ? ': ' + nombres.fiscalizador : ''), E.pie);
    L.alto(r, 30);
    return r + 1;
  }
  function disenarHojaDia(libro, h, hojaIdx) {
    var L = new Lienzo(), r = cabeceraObra(L, libro);
    r = filaFechaYClima(L, r, h, libro.autor);
    r = seccion(L, r, 'DESCRIPCIÓN DE LO EJECUTADO'); r = bloqueTexto(L, r, h.descripcion, 6);
    r = tablaRubros(L, r, h);
    r = seccion(L, r, 'ÓRDENES E INSTRUCCIONES DEL FISCALIZADOR'); r = bloqueTexto(L, r, h.ordenes, 3);
    r = seccion(L, r, 'OBSERVACIONES'); r = bloqueTexto(L, r, h.observaciones, 4);
    r = tablaUso(L, r, 'EQUIPO EN OBRA', h.equipo, false);
    r = tablaUso(L, r, 'PERSONAL EN OBRA', h.personalLista, true);
    r = croquisYFotos(L, r, h);
    firmas(L, r, h, { contratista: txt(libro.obra && libro.obra.contratista), fiscalizador: txt(libro.obra && libro.obra.fiscalizador) });
    return L;
  }

  // ---- XML de una hoja
  function colLetra(i) { return String.fromCharCode(65 + i); }
  function TablaTextos() { this.lista = []; this.mapa = {}; this.total = 0; }
  TablaTextos.prototype.ind = function (s) { this.total++; if (this.mapa[s] === undefined) { this.mapa[s] = this.lista.length; this.lista.push(s); } return this.mapa[s]; };

  function xmlHoja(L, tabla, primera, conDibujo) {
    var x = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'];
    x.push('<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:H' + Math.max(1, L.maxFila) + '"/>');
    x.push('<sheetViews><sheetView showGridLines="0"' + (primera ? ' tabSelected="1"' : '') + ' workbookViewId="0"/></sheetViews>');
    x.push('<sheetFormatPr defaultRowHeight="15"/><cols>');
    for (var c = 0; c < 8; c++) x.push('<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + COL_ANCHOS[c] + '" customWidth="1"/>');
    x.push('</cols><sheetData>');
    var rs = Object.keys(L.filas).map(Number).sort(function (a, b) { return a - b; });
    rs.forEach(function (r) {
      var f = L.filas[r];
      x.push('<row r="' + r + '"' + (f.alto ? ' ht="' + f.alto + '" customHeight="1"' : '') + '>');
      Object.keys(f.celdas).map(Number).sort(function (a, b) { return a - b; }).forEach(function (cc) {
        var ce = f.celdas[cc], ref = colLetra(cc) + r;
        if (ce.v === '' || ce.v === null || ce.v === undefined) x.push('<c r="' + ref + '" s="' + ce.s + '"/>');
        else if (typeof ce.v === 'number') x.push('<c r="' + ref + '" s="' + ce.s + '"><v>' + ce.v + '</v></c>');
        else x.push('<c r="' + ref + '" s="' + ce.s + '" t="s"><v>' + tabla.ind(String(ce.v)) + '</v></c>');
      });
      x.push('</row>');
    });
    x.push('</sheetData>');
    if (L.merges.length) {
      x.push('<mergeCells count="' + L.merges.length + '">');
      L.merges.forEach(function (m) { x.push('<mergeCell ref="' + colLetra(m[1]) + m[0] + ':' + colLetra(m[3]) + m[2] + '"/>'); });
      x.push('</mergeCells>');
    }
    x.push('<pageMargins left="0.5" right="0.5" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>');
    if (conDibujo) x.push('<drawing r:id="rId1"/>');
    x.push('</worksheet>');
    return x.join('');
  }
  function xmlDibujo(imgs, rels) {
    var NS = 'xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    var x = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr ' + NS + '>'];
    imgs.forEach(function (im, i) {
      var cx = im.w * 9525, cy = im.h * 9525, rid = 'rId' + (i + 1);
      x.push('<xdr:oneCellAnchor><xdr:from><xdr:col>' + im.c + '</xdr:col><xdr:colOff>' + (im.offX * 9525) + '</xdr:colOff><xdr:row>' + (im.r - 1) + '</xdr:row><xdr:rowOff>' + ((im.offY !== undefined ? im.offY : 4) * 9525) + '</xdr:rowOff></xdr:from>' +
        '<xdr:ext cx="' + cx + '" cy="' + cy + '"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="' + (i + 2) + '" name="' + xmlEsc(im.nombre) + '" descr="' + xmlEsc(im.nombre) + '"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>' +
        '<xdr:blipFill><a:blip r:embed="' + rid + '"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>' +
        '<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>');
    });
    x.push('</xdr:wsDr>');
    return x.join('');
  }
  var ESTILOS_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="16"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>' +
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FF2B6E5C"/><bgColor indexed="64"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFE8EEEA"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left style="thin"><color rgb="FF8A9A91"/></left><right style="thin"><color rgb="FF8A9A91"/></right><top style="thin"><color rgb="FF8A9A91"/></top><bottom style="thin"><color rgb="FF8A9A91"/></bottom><diagonal/></border>' +
    '<border><left/><right/><top style="thin"><color rgb="FF000000"/></top><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  function nombreHoja(fecha, usados) {
    var n = fecha || 'Libro';
    while (usados[n.toLowerCase()]) n += '_';
    usados[n.toLowerCase()] = 1; return n;
  }
  // libro -> Uint8Array de un .xlsx con UNA hoja por dia (solo las `opciones.fechas` si se indican)
  function construirXlsx(libro, opciones) {
    var hojas = ordenarHojas(libro.hojas, opciones && opciones.fechas), extra = opciones && (opciones.soloResumen || opciones.resumen);
    if (opciones && opciones.soloResumen) hojas = [];
    if (!hojas.length && !extra) { var vacia = hojaVacia(''); vacia.fecha = ''; hojas = [vacia]; }
    var tabla = new TablaTextos(), archivos = [], usados = {}, nombres = [], medias = {}, nMedia = 0;
    var tiposImg = {}, sobrescribe = [];
    if (extra) { var rs = lienzoResumenClima(libro, extra); hojas.push({ fecha: 'Resumen clima', _lienzo: rs }); }
    hojas.forEach(function (h, i) {
      var L = h._lienzo || disenarHojaDia(libro, h, i), n = i + 1, conDibujo = L.imgs.length > 0;
      archivos.push({ name: 'xl/worksheets/sheet' + n + '.xml', data: utf8(xmlHoja(L, tabla, i === 0, conDibujo)) });
      nombres.push(nombreHoja(h.fecha || 'Libro', usados));
      sobrescribe.push('<Override PartName="/xl/worksheets/sheet' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>');
      if (conDibujo) {
        var rels = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'];
        L.imgs.forEach(function (im, k) {
          nMedia++; tiposImg[im.img.ext] = im.img.mime;
          archivos.push({ name: 'xl/media/image' + nMedia + '.' + im.img.ext, data: im.img.bytes });
          rels.push('<Relationship Id="rId' + (k + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image' + nMedia + '.' + im.img.ext + '"/>');
        });
        rels.push('</Relationships>');
        archivos.push({ name: 'xl/drawings/drawing' + n + '.xml', data: utf8(xmlDibujo(L.imgs)) });
        archivos.push({ name: 'xl/drawings/_rels/drawing' + n + '.xml.rels', data: utf8(rels.join('')) });
        archivos.push({ name: 'xl/worksheets/_rels/sheet' + n + '.xml.rels', data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing' + n + '.xml"/></Relationships>') });
        sobrescribe.push('<Override PartName="/xl/drawings/drawing' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>');
      }
    });
    var ss = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="' + tabla.total + '" uniqueCount="' + tabla.lista.length + '">'];
    tabla.lista.forEach(function (s) { ss.push('<si><t xml:space="preserve">' + xmlEsc(s) + '</t></si>'); });
    ss.push('</sst>');
    var ct = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'];
    Object.keys(tiposImg).forEach(function (e) { ct.push('<Default Extension="' + e + '" ContentType="' + tiposImg[e] + '"/>'); });
    ct.push('<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>');
    ct = ct.concat(sobrescribe); ct.push('</Types>');
    var wb = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>'];
    var wrel = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'];
    nombres.forEach(function (nm, i) {
      wb.push('<sheet name="' + xmlEsc(nm.slice(0, 31)) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>');
      wrel.push('<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>');
    });
    wb.push('</sheets></workbook>');
    wrel.push('<Relationship Id="rId' + (nombres.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '<Relationship Id="rId' + (nombres.length + 2) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>');
    var todos = [
      { name: '[Content_Types].xml', data: utf8(ct.join('')) },
      { name: '_rels/.rels', data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') },
      { name: 'xl/workbook.xml', data: utf8(wb.join('')) },
      { name: 'xl/_rels/workbook.xml.rels', data: utf8(wrel.join('')) },
      { name: 'xl/styles.xml', data: utf8(ESTILOS_XML) },
      { name: 'xl/sharedStrings.xml', data: utf8(ss.join('')) }
    ].concat(archivos);
    return crearZip(todos);
  }

  // ------------------------------------------------------------------------------------------------ IMPRESION / PDF (HTML por hoja)
  function htmlHoja(libro, h) {
    var o = libro.obra || {}, f = h.firmas || {};
    function fila(a, b, c, d) { return '<tr><th>' + htmlEsc(a) + '</th><td>' + htmlEsc(b) + '</td><th>' + htmlEsc(c) + '</th><td>' + htmlEsc(d) + '</td></tr>'; }
    function img(rec, cls) { return rec && rec.d && partesDataUrl(rec.d) ? '<img class="' + cls + '" src="' + rec.d + '" alt="">' : ''; }
    var x = ['<section class="lo-pag"><h1>LIBRO DE OBRA</h1><table class="lo-cab">'];
    x.push('<tr><th>Obra</th><td colspan="3">' + htmlEsc(o.obra) + '</td></tr>');
    x.push(fila('Entidad contratante', o.entidad, 'Contratista', o.contratista));
    x.push(fila('Fiscalizador', o.fiscalizador, 'Ubicación', o.ubicacion));
    x.push(fila('N.º de contrato', o.contrato, 'Plazo', o.plazo));
    if (txt(o.monto).trim() || txt(o.fechaContrato).trim()) x.push(fila('Monto del contrato', o.monto, 'Suscripci\u00f3n del contrato', o.fechaContrato));
    if (txt(o.fechaInicio).trim()) x.push('<tr><th>Inicio del contrato</th><td colspan="3">' + htmlEsc(o.fechaInicio) + '</td></tr>');
    x.push('<tr><th>Equipo técnico</th><td colspan="3">' + htmlEsc(o.equipo) + '</td></tr>');
    x.push(fila('Fecha', fechaLarga(h.fecha), 'Registrado por', [txt(libro.autor && libro.autor.nombre), txt(libro.autor && libro.autor.frente)].filter(Boolean).join(' - ')));
    if (h.trabajado || h.visita) x.push(fila('D\u00eda', trabajoTexto(h), 'Visita fiscalizaci\u00f3n', visitaTexto(h)));
    x.push('<tr><th>Clima</th><td>' + htmlEsc(FRANJAS[0][2] + ' ' + FRANJAS[0][1] + ': ' + textoFranja(h, 'M', true)) + '</td><td>' + htmlEsc(FRANJAS[1][2] + ' ' + FRANJAS[1][1] + ': ' + textoFranja(h, 'T', true)) + '</td><td>' + htmlEsc(FRANJAS[2][2] + ' ' + FRANJAS[2][1] + ': ' + textoFranja(h, 'N', true)) + '</td></tr>');
    if (txt(h.horasPerdidas).trim() || txt(h.notaClima).trim()) x.push('<tr><th>Horas perdidas por clima</th><td colspan="3">' + htmlEsc(h.horasPerdidas) + ' ' + htmlEsc(h.notaClima) + '</td></tr>');
    if (txt(h.personal).trim()) x.push('<tr><th>Personal: resumen</th><td colspan="3">' + htmlEsc(h.personal) + '</td></tr>');
    x.push('</table><h2>Descripción de lo ejecutado</h2><div class="lo-texto">' + htmlEsc(h.descripcion) + '</div>');
    var rubs = (h.rubrosDia || []).filter(function (q) { return q.trabajado || txt(q.avance).trim(); });
    if (rubs.length) x.push('<h2>Rubros trabajados</h2><table class="lo-uso-tabla"><tr><th>Rubro</th><th>Avance</th></tr>' + rubs.map(function (q) { return '<tr><td>' + htmlEsc((q.item ? q.item + ' ' : '') + q.nombre) + '</td><td>' + htmlEsc(txt(q.avance) + (q.unidad && txt(q.avance) ? ' ' + q.unidad : '')) + '</td></tr>'; }).join('') + '</table>');
    x.push('<h2>\u00d3rdenes e instrucciones del fiscalizador</h2><div class="lo-texto">' + htmlEsc(h.ordenes) + '</div>');
    x.push('<h2>Observaciones</h2><div class="lo-texto">' + htmlEsc(h.observaciones) + '</div>');
    function tabla(tit, filas, personal) {
      var ds = (filas || []).filter(filaCuenta), t = ['<h2>' + tit + '</h2><table class="lo-uso-tabla"><tr><th>' + (personal ? 'Persona / cargo' : 'Equipo') + '</th><th>N.\u00ba</th><th>Us\u00f3</th><th>Horas / cant.</th><th>Nota</th></tr>'];
      if (!ds.length) t.push('<tr><td colspan="5">(nada marcado este d\u00eda)</td></tr>');
      ds.forEach(function (f) { t.push('<tr><td>' + htmlEsc(personal && f.cargo && claveDe(f.cargo) !== claveDe(f.nombre) ? f.nombre + ' (' + f.cargo + ')' : f.nombre) + '</td><td>' + htmlEsc(f.usado && !txt(f.num).trim() ? '1' : f.num) + '</td><td>' + (f.usado ? '\u2714' : '\u2014') + '</td><td>' + htmlEsc(f.cant) + '</td><td>' + htmlEsc(f.nota) + '</td></tr>'); });
      t.push('</table>'); return t.join('');
    }
        x.push(tabla('Equipo en obra', h.equipo, false)); x.push(tabla('Personal en obra', h.personalLista, true));
    x.push('<h2>Croquis</h2><div class="lo-croquis">' + img(h.croquis, 'lo-img-croquis') + '</div>');
    if (h.fotos && h.fotos.length) x.push('<h2>Fotos</h2><div class="lo-fotos">' + h.fotos.map(function (p) { return img(p, 'lo-img-foto'); }).join('') + '</div>');
    x.push('<div class="lo-firmas"><div class="lo-firma">' + img(f.contratista, 'lo-img-firma') + '<div class="lo-linea">Residente / Contratista' + (o.contratista ? ': ' + htmlEsc(o.contratista) : '') + '</div></div>' +
      '<div class="lo-firma">' + img(f.fiscalizador, 'lo-img-firma') + '<div class="lo-linea">Fiscalización' + (o.fiscalizador ? ': ' + htmlEsc(o.fiscalizador) : '') + '</div></div></div></section>');
    return x.join('');
  }
  function htmlImpresion(libro, fechas) {
    var hojas = ordenarHojas(libro.hojas, fechas);
    return hojas.length ? hojas.map(function (h) { return htmlHoja(libro, h); }).join('') : '<section class="lo-pag"><p>No hay hojas para imprimir.</p></section>';
  }
  function documentoImprimible(libro, fechas, css, htmlListo) {
    return '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Libro de obra</title><style>' + (css || '') + '</style></head><body class="lo-doc">' + (htmlListo || htmlImpresion(libro, fechas)) + '</body></html>';
  }

  // ------------------------------------------------------------------------------------------------ FORMATOS DE SALIDA
  // El celular captura SIEMPRE el mismo contenido; los formatos son solo como sale impreso. «etr» es el nuestro; los de las entidades se agregan con registrarFormatoDef (libro_formatos.js).
  var FORMATOS = { etr: { id: 'etr', nombre: 'Formato ETR', xlsx: function (libro, fechas) { return construirXlsx(libro, fechas ? { fechas: fechas } : null); }, html: function (libro, fechas) { return htmlImpresion(libro, fechas); } } };
  function registrarFormato(f) { FORMATOS[f.id] = f; return f; }

  // ------------------------------------------------------------------------------------------------ GUARDADO LOCAL (en el celular, sin internet)
  // Un almacen es {nombre, leer(clave)->Promise<texto|null>, guardar(clave, texto)->Promise, borrar(clave)->Promise}
  function almacenMemoria() {
    var m = {};
    return { nombre: 'memoria', leer: function (k) { return Promise.resolve(m[k] === undefined ? null : m[k]); },
      guardar: function (k, v) { m[k] = v; return Promise.resolve(); }, borrar: function (k) { delete m[k]; return Promise.resolve(); } };
  }
  function almacenLocalStorage() {
    return { nombre: 'localStorage',
      leer: function (k) { try { return Promise.resolve(global.localStorage.getItem('etr_lo::' + k)); } catch (e) { return Promise.reject(e); } },
      guardar: function (k, v) { try { global.localStorage.setItem('etr_lo::' + k, v); return Promise.resolve(); } catch (e) { return Promise.reject(e); } },
      borrar: function (k) { try { global.localStorage.removeItem('etr_lo::' + k); return Promise.resolve(); } catch (e) { return Promise.reject(e); } } };
  }
  function almacenIndexedDB() {
    var dbp = new Promise(function (res, rej) {
      var rq = global.indexedDB.open('etr_libro_obra', 1);
      rq.onupgradeneeded = function () { rq.result.createObjectStore('kv'); };
      rq.onsuccess = function () { res(rq.result); }; rq.onerror = function () { rej(rq.error); }; rq.onblocked = function () { rej(new Error('IndexedDB bloqueada')); };
    });
    function tx(modo, fn) {
      return dbp.then(function (db) {
        return new Promise(function (res, rej) {
          var t = db.transaction('kv', modo), rq = fn(t.objectStore('kv'));
          t.oncomplete = function () { res(rq && rq.result !== undefined ? rq.result : null); }; t.onerror = function () { rej(t.error); }; t.onabort = function () { rej(t.error || new Error('Transacción cancelada')); };
        });
      });
    }
    return { nombre: 'indexedDB', leer: function (k) { return tx('readonly', function (s) { return s.get(k); }); },
      guardar: function (k, v) { return tx('readwrite', function (s) { return s.put(v, k); }); }, borrar: function (k) { return tx('readwrite', function (s) { return s.delete(k); }); } };
  }
  function crearAlmacen() {
    try { if (global.indexedDB) return almacenIndexedDB(); } catch (e) { /* sigue */ }
    try { if (global.localStorage) return almacenLocalStorage(); } catch (e2) { /* sigue */ }
    return almacenMemoria();
  }

  // ------------------------------------------------------------------------------------------------ PANTALLA
  function h(tag, attrs, hijos) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) { if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue; var v = attrs[k];
      if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v); else if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v === true ? '' : v); }
    (hijos || []).forEach(function (c) { if (c) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }

  // ---- Area de dibujo (croquis y firmas): dedo o lapiz, deshacer y borrar
  function Pad(canvas, o) {
    var self = this;
    this.cv = canvas; this.w = o.ancho; this.h = o.alto; canvas.width = this.w; canvas.height = this.h;
    this.ctx = canvas.getContext('2d'); this.trazos = []; this.color = o.color || '#111111'; this.grosor = o.grosor || 3; this.base = null;
    this.alCambiar = o.alCambiar || function () {}; this.actual = null;
    canvas.style.touchAction = 'none';
    function pt(ev) { var r = canvas.getBoundingClientRect(); return [Math.round((ev.clientX - r.left) * self.w / r.width), Math.round((ev.clientY - r.top) * self.h / r.height)]; }
    canvas.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      ev.preventDefault(); try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* sin captura */ }
      self.actual = { c: self.color, g: self.grosor, p: [pt(ev)] }; self.puntoNuevo();
    });
    canvas.addEventListener('pointermove', function (ev) {
      if (!self.actual) return; ev.preventDefault();
      var lista = (ev.getCoalescedEvents && ev.getCoalescedEvents().length) ? ev.getCoalescedEvents() : [ev];
      for (var i = 0; i < lista.length; i++) self.actual.p.push(pt(lista[i]));
      self.segmento();
    });
    function fin(ev) { if (!self.actual) return; if (ev && ev.preventDefault) ev.preventDefault(); self.trazos.push(self.actual); self.actual = null; self.alCambiar(self); }
    canvas.addEventListener('pointerup', fin); canvas.addEventListener('pointercancel', fin);
    this.redibujar();
  }
  Pad.prototype.estiloTrazo = function (t) { var c = this.ctx; c.strokeStyle = t.c; c.fillStyle = t.c; c.lineWidth = t.g; c.lineCap = 'round'; c.lineJoin = 'round'; };
  Pad.prototype.puntoNuevo = function () { var t = this.actual, c = this.ctx; this.estiloTrazo(t); c.beginPath(); c.arc(t.p[0][0], t.p[0][1], t.g / 2, 0, Math.PI * 2); c.fill(); };
  Pad.prototype.segmento = function () {
    var t = this.actual, c = this.ctx, n = t.p.length; if (n < 2) return;
    this.estiloTrazo(t); c.beginPath(); c.moveTo(t.p[Math.max(0, n - 3)][0], t.p[Math.max(0, n - 3)][1]);
    for (var i = Math.max(1, n - 2); i < n; i++) c.lineTo(t.p[i][0], t.p[i][1]);
    c.stroke();
  };
  Pad.prototype.redibujar = function () {
    var c = this.ctx; c.fillStyle = '#ffffff'; c.fillRect(0, 0, this.w, this.h);
    if (this.base) c.drawImage(this.base, 0, 0, this.w, this.h);
    for (var i = 0; i < this.trazos.length; i++) {
      var t = this.trazos[i]; this.estiloTrazo(t); c.beginPath(); c.moveTo(t.p[0][0], t.p[0][1]);
      if (t.p.length === 1) { c.arc(t.p[0][0], t.p[0][1], t.g / 2, 0, Math.PI * 2); c.fill(); continue; }
      for (var k = 1; k < t.p.length; k++) c.lineTo(t.p[k][0], t.p[k][1]); c.stroke();
    }
  };
  Pad.prototype.deshacer = function () { if (!this.trazos.length) return; this.trazos.pop(); this.redibujar(); this.alCambiar(this); };
  Pad.prototype.borrar = function () { this.trazos = []; this.base = null; this.redibujar(); this.alCambiar(this); };
  Pad.prototype.vacio = function () { return !this.trazos.length && !this.base; };
  Pad.prototype.exportar = function () {
    if (this.vacio()) return null;
    return { d: this.cv.toDataURL('image/png'), w: this.w, h: this.h, trazos: this.trazos.map(function (t) { return { c: t.c, g: t.g, p: t.p }; }) };
  };
  Pad.prototype.cargar = function (rec) {
    var self = this; this.trazos = []; this.base = null;
    if (rec && rec.trazos && rec.trazos.length) this.trazos = rec.trazos.map(function (t) { return { c: t.c, g: t.g, p: t.p }; });
    else if (rec && rec.d) { var im = new Image(); im.onload = function () { self.base = im; self.redibujar(); }; im.src = rec.d; }
    this.redibujar();
  };

  // ---- Foto reducida (maximo `lado` px por el lado largo, JPEG)
  function reducirImagen(archivo, lado, calidad) {
    lado = lado || 1280; calidad = calidad || 0.72;
    return new Promise(function (res, rej) {
      var url = global.URL.createObjectURL(archivo), im = new Image();
      im.onload = function () {
        var f = Math.min(1, lado / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.max(1, Math.round(im.naturalWidth * f)), hh = Math.max(1, Math.round(im.naturalHeight * f));
        var cv = document.createElement('canvas'); cv.width = w; cv.height = hh;
        var cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, hh); cx.drawImage(im, 0, 0, w, hh);
        global.URL.revokeObjectURL(url); res({ d: cv.toDataURL('image/jpeg', calidad), w: w, h: hh, nombre: txt(archivo.name) });
      };
      im.onerror = function () { global.URL.revokeObjectURL(url); rej(new Error('No se pudo leer la foto.')); };
      im.src = url;
    });
  }

  // ---- Entregar un archivo al usuario: puente nativo del visor -> compartir del sistema -> descarga normal
  function entregarArchivo(nombre, datos, mime, opciones) {
    var bytes = typeof datos === 'string' ? utf8(datos) : datos;
    if (opciones && opciones.entregar) return Promise.resolve(opciones.entregar(nombre, bytes, mime));
    if (global.EtrArchivos && typeof global.EtrArchivos.guardar === 'function') {
      try { global.EtrArchivos.guardar(nombre, bytesAB64(bytes), mime); return Promise.resolve('puente'); } catch (e) { /* sigue */ }
    }
    var blob = new Blob([bytes], { type: mime });
    try {
      if (typeof File !== 'undefined' && global.navigator && navigator.canShare) {
        var arch = new File([blob], nombre, { type: mime });
        if (navigator.canShare({ files: [arch] })) return navigator.share({ files: [arch], title: nombre }).then(function () { return 'compartir'; }, function (e) { if (e && e.name === 'AbortError') return 'cancelado'; throw e; });
      }
    } catch (e2) { /* sigue */ }
    var url = global.URL.createObjectURL(blob), a = h('a', { href: url, download: nombre });
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { global.URL.revokeObjectURL(url); }, 30000);
    return Promise.resolve('descarga');
  }
  function imprimirHtmlSuelto(html, opciones) {
    if (opciones && opciones.imprimir) return Promise.resolve(opciones.imprimir(documentoImprimible(null, null, CSS_IMPRESION_MINIMO, html)));
    if (global.EtrArchivos && typeof global.EtrArchivos.imprimirHtml === 'function') {
      try { global.EtrArchivos.imprimirHtml(documentoImprimible(null, null, CSS_IMPRESION_MINIMO, html), 'Libro de obra'); return Promise.resolve('puente'); } catch (e) { /* sigue */ }
    }
    var raiz = h('div', { class: 'lo-print-root' }); raiz.innerHTML = html;
    document.body.appendChild(raiz); document.body.classList.add('lo-imprimiendo');
    function limpiar() { document.body.classList.remove('lo-imprimiendo'); if (raiz.parentNode) raiz.parentNode.removeChild(raiz); global.removeEventListener('afterprint', limpiar); }
    global.addEventListener('afterprint', limpiar);
    try { global.print(); } finally { setTimeout(limpiar, 60000); }
    return Promise.resolve('imprimir');
  }
  // formato: el objeto de FORMATOS (ETR o el de una entidad); sin formato, el ETR
  function imprimirHojas(libro, fechas, opciones, formato) {
    var html = (formato || FORMATOS.etr).html(libro, fechas);
    return imprimirHtmlSuelto(html, opciones);
  }
  var CSS_IMPRESION_MINIMO = 'body{font:12px Arial,sans-serif}.lo-pag{page-break-after:always}h1{text-align:center;font-size:18px}h2{font-size:13px;background:#2B6E5C;color:#fff;padding:3px 6px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #777;padding:3px 6px;text-align:left}th{background:#e8eeea;width:18%}.lo-texto{border:1px solid #777;min-height:90px;padding:6px;white-space:pre-wrap}.lo-croquis{border:1px solid #777;min-height:220px;text-align:center}.lo-img-croquis{max-width:100%;max-height:420px}.lo-img-foto{max-width:48%;max-height:260px;margin:2px}.lo-firmas{display:flex;gap:24px;margin-top:20px}.lo-firma{flex:1;text-align:center}.lo-img-firma{max-height:90px;max-width:100%}.lo-linea{border-top:1px solid #000;margin-top:70px;padding-top:3px;font-weight:bold}';

  // ---- La pantalla del libro (pensada para obra: sol, guantes y prisa; casi todo se hace tocando)
  function abrir(contenedor, datosObra, opciones) {
    opciones = opciones || {};
    var almacen = opciones.almacen || crearAlmacen(), obra = normalizarDatosObra(datosObra), clave = 'libro::' + (obra.cod || 'sin-codigo');
    var avisoAlmacen = '';
    return almacen.leer(clave).then(null, function () {
      // el almacen escogido solo no sirve (p. ej. IndexedDB bloqueada): se prueba con localStorage y, si tampoco, con memoria (con aviso claro)
      if (opciones.almacen) throw new Error('No se pudo abrir el almacenamiento del celular.');
      almacen = almacenLocalStorage(); avisoAlmacen = 'El almacenamiento principal del celular no respondió; se guarda en el secundario.';
      return almacen.leer(clave).then(null, function () { almacen = almacenMemoria(); avisoAlmacen = 'ATENCIÓN: este celular no deja guardar. Saca una copia (.etrlibro) antes de cerrar la app.'; return null; });
    }).then(function (guardado) {
      function json(k) { return almacen.leer(k).then(function (t) { try { return t ? JSON.parse(t) : null; } catch (e) { return null; } }, function () { return null; }); }
      return Promise.all([Promise.resolve(guardado), json('frases::global'), json('ajustes::global')]);
    }).then(function (res) {
      var guardado = res[0], libro, avisosCarga = avisoAlmacen ? [avisoAlmacen] : [];
      if (guardado) {
        try { var lec = leerEtrLibro(guardado); libro = lec.libro; avisosCarga = avisosCarga.concat(lec.avisos); }
        catch (e) { avisosCarga.push('El libro guardado no se pudo leer; se empezó uno nuevo (el dañado queda en el respaldo).'); almacen.guardar(clave + '::danado', guardado); libro = nuevoLibro(obra, opciones.autor); }
        // lo que el programa manda NO pisa lo que el ingeniero ya cambio: solo rellena lo que esta vacio
        CAMPOS_OBRA.forEach(function (c) { if (!txt(libro.obra[c[0]]).trim() && obra.campos[c[0]]) libro.obra[c[0]] = obra.campos[c[0]]; });
        if (!libro.cod) libro.cod = obra.cod;
        mezclarListasPaquete(libro, obra);
        if (obra.programa && obra.programa.length) libro.programa = obra.programa;   // el programa de obra (cronograma) es siempre el ultimo que mando el programa
        if (opciones.autor) { if (!libro.autor.nombre) libro.autor.nombre = txt(opciones.autor.nombre); if (!libro.autor.frente) libro.autor.frente = txt(opciones.autor.frente); }
      } else libro = nuevoLibro(obra, opciones.autor);
      libro.hojas.forEach(function (hh) { sincronizarHoja(libro, hh); sincronizarRubros(libro, hh); });   // las hojas de antes reciben tambien lo nuevo (sin marcar)
      var p = new PantallaLibro(contenedor, libro, almacen, clave, opciones, avisosCarga);
      p.frases = frasesLimpiar(res[1]); p.ajustes = res[2] || {};
      p.armar();
      return p;
    });
  }

  function PantallaLibro(contenedor, libro, almacen, clave, opciones, avisos) {
    var self = this;
    this.libro = libro; this.almacen = almacen; this.clave = clave; this.opciones = opciones; this.cont = contenedor;
    this.fecha = esFechaISO(opciones.fecha) ? opciones.fecha : hoyISO(); this.temporizador = null; this.pendiente = false; this.pads = {}; this.frases = frasesNuevo(); this.ajustes = {};
    this.mensajeTxt = avisos && avisos.length ? avisos.join(' ') : '';
    this.guardado = { estado: 'listo', cuando: 0 };   // estado: listo | guardando | fallo
    this.ultimoGuardado = Promise.resolve(); this.reintento = null; this.reloj = null; this.otroClima = {}; this.editarFrases = false; this.frasesTodas = false; this.resumen = null;
    contenedor.classList.add('lo-raiz'); contenedor.innerHTML = '';
    this.alSalir = function () { self.guardarYa(); };
    this.antesDeSalir = function (ev) { if (self.tieneSinGuardar()) { ev.preventDefault(); ev.returnValue = 'Hay cambios sin guardar en el libro de obra.'; return ev.returnValue; } };
    if (global.addEventListener) { global.addEventListener('pagehide', this.alSalir); global.addEventListener('beforeunload', this.antesDeSalir); }
    this.alOcultar = function () { if (document.visibilityState === 'hidden') self.guardarYa(); };
    if (global.document) document.addEventListener('visibilitychange', this.alOcultar);
  }
  // el visor puede preguntar esto antes de dejar la pantalla del libro (o el boton «atras» de Android)
  PantallaLibro.prototype.tieneSinGuardar = function () { return this.pendiente || this.guardado.estado === 'guardando' || this.guardado.estado === 'fallo'; };
  PantallaLibro.prototype.programarGuardado = function () {
    var self = this; this.pendiente = true; this.pintarEstado('guardando');
    clearTimeout(this.temporizador); this.temporizador = setTimeout(function () { self.guardarYa(); }, 500);
  };
  PantallaLibro.prototype.guardarYa = function () {
    var self = this; clearTimeout(this.temporizador);
    if (!this.pendiente) return this.ultimoGuardado;
    this.pendiente = false; this.libro.actualizado = ahoraISO(); this.pintarEstado('guardando');
    var intento = this.almacen.guardar(this.clave, serializar(this.libro));
    this.ultimoGuardado = intento.then(function () {
      clearTimeout(self.reintento);
      if (!self.pendiente) self.pintarEstado('listo', Date.now()); else self.pintarEstado('guardando');
    }, function () {
      self.pendiente = true; self.pintarEstado('fallo');
      clearTimeout(self.reintento); self.reintento = setTimeout(function () { self.guardarYa(); }, 3000);   // reintenta solo
    });
    return this.ultimoGuardado;
  };
  PantallaLibro.prototype.guardarFrases = function () { try { this.almacen.guardar('frases::global', JSON.stringify(this.frases)); } catch (e) { /* no es grave */ } };
  PantallaLibro.prototype.guardarAjustes = function () { try { this.almacen.guardar('ajustes::global', JSON.stringify(this.ajustes)); } catch (e) { /* no es grave */ } };
  PantallaLibro.prototype.pintarEstado = function (estado, cuando) {
    if (estado) this.guardado.estado = estado; if (cuando) this.guardado.cuando = cuando;
    if (!this.elEstado) return;
    var g = this.guardado, t;
    if (g.estado === 'guardando') t = 'Guardando…';
    else if (g.estado === 'fallo') t = 'Sin guardar: reintentando…';
    else if (g.cuando) { var seg = Math.max(0, Math.round((Date.now() - g.cuando) / 1000)); t = 'Guardado ✔ ' + (seg < 2 ? 'ahora' : 'hace ' + (seg < 60 ? seg + ' s' : Math.round(seg / 60) + ' min')); }
    else t = 'Todo guardado ✔';
    this.elEstado.textContent = t; this.elEstado.className = 'lo-estado' + (g.estado === 'fallo' ? ' lo-malo' : g.estado === 'guardando' ? ' lo-ocupado' : ' lo-bien');
  };
  PantallaLibro.prototype.mensaje = function (t, malo) { this.mensajeTxt = t; if (this.elMsg) { this.elMsg.textContent = t; this.elMsg.className = 'lo-msg' + (malo ? ' lo-malo' : '') + (t ? '' : ' lo-oculto'); } };
  PantallaLibro.prototype.hojaActual = function () { return buscarHoja(this.libro, this.fecha); };
  PantallaLibro.prototype.tocar = function () { var hh = this.hojaActual(); if (hh) hh.actualizado = ahoraISO(); this.programarGuardado(); if (this.elChips) this.pintarChips(); };   // la lista de dias muestra el ● apenas se escribe algo

  PantallaLibro.prototype.armar = function () {
    var self = this, libro = this.libro;
    this.cont.innerHTML = '';
    var cab = h('div', { class: 'lo-cabecera' }, [h('div', { class: 'lo-titulo', text: 'Libro de obra' }), h('div', { class: 'lo-obra', text: libro.obra.obra || libro.cod || '' })]);
    this.elEstado = h('div', { class: 'lo-estado lo-bien', text: '' });
    this.elMsg = h('div', { class: 'lo-msg lo-oculto' });
    this.cont.appendChild(cab); this.cont.appendChild(this.elEstado); this.cont.appendChild(this.elMsg);
    this.cont.appendChild(this.panelFechas());
    this.zonaHoja = h('div', { class: 'lo-zona-hoja' }); this.cont.appendChild(this.zonaHoja);
    this.cont.appendChild(this.panelDatos());
    this.cont.appendChild(this.panelExportar());
    this.cont.appendChild(this.panelResumen());
    this.pintarHoja(); this.mensaje(this.mensajeTxt); this.pintarEstado();
    clearInterval(this.reloj); this.reloj = setInterval(function () { if (self.guardado.estado === 'listo') self.pintarEstado(); }, 1000);
  };
  PantallaLibro.prototype.campoTexto = function (rotulo, valor, alCambiar, opc) {
    opc = opc || {};
    var el = opc.largo ? h('textarea', { rows: opc.filas || 3, class: 'lo-entrada', autocapitalize: 'sentences' }) : h('input', { type: 'text', class: 'lo-entrada' });
    if (opc.campo) el.setAttribute('data-campo', opc.campo);
    el.value = valor || '';
    el.addEventListener('input', function () { alCambiar(el.value); });
    var hijos = [h('span', { class: 'lo-rotulo', text: rotulo }), el];
    if (opc.dictado) hijos.push(h('span', { class: 'lo-ayuda-dictado', text: '🎤 Toque el micrófono del teclado para dictar.' }));
    var lab = h('label', { class: 'lo-campo' }, hijos); lab.campoEl = el; return lab;
  };
  // ---- Chips grandes (44 px) de opcion: tocar marca, volver a tocar desmarca
  function chip(texto, activo, alTocar, extra) {
    var b = h('button', { type: 'button', class: 'lo-chip-op' + (activo ? ' lo-on' : '') + (extra ? ' ' + extra : ''), text: texto, 'aria-pressed': activo ? 'true' : 'false' });
    b.addEventListener('click', alTocar); return b;
  }
  // numero con - y + grandes y teclado numerico (no el completo)
  function numeroEnStepper(valor, paso, minimo, alCambiar, claseInput, placeholder) {
    var inp = h('input', { type: 'text', inputmode: 'decimal', class: 'lo-entrada lo-step-in ' + (claseInput || ''), placeholder: placeholder || '' }); inp.value = valor || '';
    function base() { var n = numeroDe(inp.value); return n === null ? (placeholder ? Number(placeholder) - paso * 0 : 0) : n; }
    function aplicar(n) { n = Math.round(n * 100) / 100; inp.value = String(n).replace('.', ','); alCambiar(inp.value); }
    var menos = h('button', { type: 'button', class: 'lo-step-b lo-menos', text: '−', 'aria-label': 'menos' }), mas = h('button', { type: 'button', class: 'lo-step-b lo-mas', text: '+', 'aria-label': 'más' });
    menos.addEventListener('click', function () { aplicar(Math.max(minimo, base() - paso)); });
    mas.addEventListener('click', function () { aplicar(base() + paso); });
    inp.addEventListener('input', function () { alCambiar(inp.value); });
    return h('div', { class: 'lo-step' }, [menos, inp, mas]);
  }
  PantallaLibro.prototype.panelDatos = function () {
    var self = this, libro = this.libro, det = h('details', { class: 'lo-panel lo-datos' });
    det.appendChild(h('summary', { text: 'Datos de la obra (puedes cambiarlos)' }));
    var cuerpo = h('div', { class: 'lo-rejilla' });
    cuerpo.appendChild(this.campoTexto('Tu nombre', libro.autor.nombre, function (v) { libro.autor.nombre = v; self.programarGuardado(); }));
    cuerpo.appendChild(this.campoTexto('Frente de trabajo / cargo', libro.autor.frente, function (v) { libro.autor.frente = v; self.programarGuardado(); }));
    CAMPOS_OBRA.forEach(function (c) {
      cuerpo.appendChild(self.campoTexto(c[1], libro.obra[c[0]], function (v) { libro.obra[c[0]] = v; self.programarGuardado(); }, c[0] === 'equipo' ? { largo: true, filas: 2 } : null));
    });
    det.appendChild(cuerpo);
    if (!libro.autor.nombre) det.open = true;
    return det;
  };
  // ---- Navegacion de dias: lista de hojas, anterior / siguiente, ir a fecha
  function sumarDias(iso, n) { var d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) + n * 86400000); return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()); }
  function estaFirmada(hh) { return !!(hh.firmas && (hh.firmas.contratista || hh.firmas.fiscalizador)); }
  PantallaLibro.prototype.panelFechas = function () {
    var self = this, caja = h('div', { class: 'lo-panel lo-fechas' });
    var entrada = h('input', { type: 'date', class: 'lo-entrada lo-fecha', value: this.fecha, 'aria-label': 'Ir a la fecha' });
    entrada.addEventListener('change', function () { if (esFechaISO(entrada.value)) self.escogerFecha(entrada.value); });
    this.elFecha = entrada; this.elChips = h('div', { class: 'lo-chips' });
    caja.appendChild(h('div', { class: 'lo-fila lo-nav' }, [
      h('button', { type: 'button', class: 'lo-boton lo-grande lo-anterior', text: '◀ Día anterior', onclick: function () { self.escogerFecha(sumarDias(self.fecha, -1)); } }),
      h('button', { type: 'button', class: 'lo-boton lo-grande lo-siguiente', text: 'Día siguiente ▶', onclick: function () { self.escogerFecha(sumarDias(self.fecha, 1)); } })]));
    caja.appendChild(h('div', { class: 'lo-fila' }, [h('span', { class: 'lo-rotulo', text: 'Ir a fecha:' }), entrada, h('button', { type: 'button', class: 'lo-boton lo-grande lo-hoy', text: 'Hoy', onclick: function () { self.escogerFecha(hoyISO()); } })]));
    caja.appendChild(h('div', { class: 'lo-rotulo', text: 'Hojas ya creadas (● tiene contenido, ✔ firmada). Toca una para abrirla y corregirla:' }));
    caja.appendChild(this.elChips); this.pintarChips();
    return caja;
  };
  PantallaLibro.prototype.pintarChips = function () {
    var self = this, hojas = ordenarHojas(this.libro.hojas); this.elChips.innerHTML = '';
    if (!hojas.length) { this.elChips.appendChild(h('span', { class: 'lo-nota', text: 'Todavía no hay hojas. Escoge un día y toca «Crear hoja».' })); return; }
    hojas.forEach(function (hh) {
      var marca = (hojaTieneContenido(hh) ? ' ●' : '') + (estaFirmada(hh) ? ' ✔' : '');
      self.elChips.appendChild(h('button', { type: 'button', class: 'lo-chip' + (hh.fecha === self.fecha ? ' lo-activo' : ''), text: fechaCorta(hh.fecha).slice(0, 5) + marca, title: fechaLarga(hh.fecha), onclick: function () { self.escogerFecha(hh.fecha); } }));
    });
  };
  PantallaLibro.prototype.escogerFecha = function (f) {
    this.guardarPads(); this.pendiente = true; this.guardarYa();   // al cambiar de dia se guarda antes
    this.fecha = f; this.elFecha.value = f; this.otroClima = {}; this.pintarChips(); this.pintarHoja();
  };
  PantallaLibro.prototype.guardarPads = function () {
    var hh = this.hojaActual(); if (!hh || !this.pads.croquis) return;
    hh.croquis = this.pads.croquis.exportar();
    ['contratista', 'fiscalizador'].forEach(function (k) { var p = this.pads[k]; if (p) { var e = p.exportar(); hh.firmas[k] = e ? { d: e.d, w: e.w, h: e.h } : null; } }, this);
  };
  PantallaLibro.prototype.crearHoja = function (copiar) {
    var nueva = hojaVacia(this.fecha); sincronizarHoja(this.libro, nueva); sincronizarRubros(this.libro, nueva);
    var de = copiar ? copiarDelAnterior(this.libro, nueva) : null;
    this.libro.hojas.push(nueva); this.tocar(); this.pintarChips(); this.pintarHoja();
    if (de) this.mensaje('Hoja creada copiando del ' + fechaCorta(de) + ': mismo personal, equipo y clima. Corrige solo lo que cambió.');
  };
  PantallaLibro.prototype.pintarHoja = function () {
    var self = this, hh = this.hojaActual(), z = this.zonaHoja, abiertos = {};
    Array.prototype.forEach.call(z.querySelectorAll('details'), function (d, i) { abiertos[i] = d.open; });
    z.innerHTML = ''; this.pads = {};
    if (!hh) {
      var previas = ordenarHojas(this.libro.hojas).filter(function (x) { return x.fecha < self.fecha; }), ultima = previas[previas.length - 1];
      var hijos = [h('p', { text: 'No hay hoja del ' + fechaLarga(this.fecha) + '. Si ese día no se trabajó, no hace falta crearla; si se te pasó, créala ahora.' }),
        h('button', { type: 'button', class: 'lo-boton lo-grande lo-primario lo-crear', text: 'Crear hoja de este día', onclick: function () { self.crearHoja(false); } })];
      if (ultima) hijos.push(h('button', { type: 'button', class: 'lo-boton lo-grande lo-copiar', text: '⎘ Copiar del día anterior (' + fechaCorta(ultima.fecha).slice(0, 5) + ')', onclick: function () { self.crearHoja(true); } }),
        h('p', { class: 'lo-nota', text: 'Copia el mismo personal, equipos, clima y frente. No copia firmas, fotos ni croquis.' }));
      z.appendChild(h('div', { class: 'lo-panel lo-vacia' }, hijos));
      return;
    }
    z.appendChild(h('h3', { class: 'lo-fecha-larga', text: fechaLarga(hh.fecha) }));
    z.appendChild(this.panelTrabajo(hh)); z.appendChild(this.panelClima(hh)); z.appendChild(this.panelVisita(hh));
    if ((hh.rubrosDia || []).length) z.appendChild(this.panelRubros(hh));
    var textos = h('div', { class: 'lo-panel' });
    var cDesc = this.campoTexto('Descripción de lo ejecutado', hh.descripcion, function (v) { hh.descripcion = v; self.tocar(); }, { largo: true, filas: 5, campo: 'descripcion', dictado: true });
    textos.appendChild(this.chipsFrases('descripcion', cDesc.campoEl, hh)); textos.appendChild(cDesc);
    var cObs = this.campoTexto('Observaciones', hh.observaciones, function (v) { hh.observaciones = v; self.tocar(); }, { largo: true, filas: 4, campo: 'observaciones', dictado: true });
    textos.appendChild(this.chipsFrases('observaciones', cObs.campoEl, hh)); textos.appendChild(cObs);
    textos.appendChild(this.campoTexto('Órdenes e instrucciones del fiscalizador', hh.ordenes, function (v) { hh.ordenes = v; self.tocar(); }, { largo: true, filas: 3, campo: 'ordenes', dictado: true }));
    z.appendChild(textos);
    z.appendChild(this.panelUso(hh, 'equipo')); z.appendChild(this.panelUso(hh, 'personal'));
    z.appendChild(h('div', { class: 'lo-panel' }, [this.campoTexto('Personal: resumen o novedades (la lista de personas está arriba)', hh.personal, function (v) { hh.personal = v; self.tocar(); }, { largo: true, filas: 2, campo: 'personal', dictado: true })]));
    z.appendChild(this.panelCroquis(hh)); z.appendChild(this.panelFotos(hh)); z.appendChild(this.panelFirmas(hh));
    Array.prototype.forEach.call(z.querySelectorAll('details'), function (d, i) { if (abiertos[i] !== undefined) d.open = abiertos[i]; });
    var seguro = false, btn = h('button', { type: 'button', class: 'lo-boton lo-peligro', text: 'Borrar esta hoja' });
    btn.addEventListener('click', function () {
      if (!seguro) { seguro = true; btn.textContent = '¿Seguro? Toca otra vez para borrar'; setTimeout(function () { seguro = false; btn.textContent = 'Borrar esta hoja'; }, 4000); return; }
      self.libro.hojas = self.libro.hojas.filter(function (x) { return x !== hh; }); self.pads = {}; self.tocar(); self.pintarChips(); self.pintarHoja(); self.mensaje('Hoja borrada.');
    });
    z.appendChild(h('div', { class: 'lo-panel' }, [btn]));
  };
  // ---- Se trabajo / no se trabajo (y por que)
  PantallaLibro.prototype.panelTrabajo = function (hh) {
    var self = this, caja = h('div', { class: 'lo-panel lo-trabajo' });
    caja.appendChild(h('div', { class: 'lo-rotulo', text: '¿Se trabajó hoy?' }));
    var fila = h('div', { class: 'lo-chips-op' }); caja.appendChild(fila);
    fila.appendChild(chip('✔ Sí', hh.trabajado === 'si', function () { hh.trabajado = hh.trabajado === 'si' ? '' : 'si'; hh.motivoNo = ''; self.tocar(); self.pintarHoja(); }, 'lo-trab-si'));
    fila.appendChild(chip('✘ No', hh.trabajado === 'no', function () { hh.trabajado = hh.trabajado === 'no' ? '' : 'no'; if (hh.trabajado !== 'no') hh.motivoNo = ''; self.tocar(); self.pintarHoja(); }, 'lo-trab-no'));
    if (hh.trabajado === 'no') {
      caja.appendChild(h('div', { class: 'lo-rotulo', text: 'Motivo (toca uno):' }));
      var m = h('div', { class: 'lo-chips-op' }); caja.appendChild(m);
      MOTIVOS.forEach(function (mo) { m.appendChild(chip(mo[1], hh.motivoNo === mo[0], function () { hh.motivoNo = hh.motivoNo === mo[0] ? '' : mo[0]; self.tocar(); self.pintarHoja(); }, 'lo-motivo-' + mo[0])); });
      if (hh.motivoNo === 'otro') {
        var t = h('input', { type: 'text', class: 'lo-entrada lo-motivo-txt', placeholder: 'Motivo (corto)', maxlength: 60 }); t.value = hh.motivoTxt || '';
        t.addEventListener('input', function () { hh.motivoTxt = t.value; self.tocar(); }); caja.appendChild(t);
      }
    }
    return caja;
  };
  PantallaLibro.prototype.panelVisita = function (hh) {
    var self = this, caja = h('div', { class: 'lo-panel lo-visita' }, [h('div', { class: 'lo-rotulo', text: '¿Visita de la fiscalización hoy?' })]), f = h('div', { class: 'lo-chips-op' }); caja.appendChild(f);
    f.appendChild(chip('✔ Sí', hh.visita === 'si', function () { hh.visita = hh.visita === 'si' ? '' : 'si'; self.tocar(); self.pintarHoja(); }, 'lo-vis-si'));
    f.appendChild(chip('No', hh.visita === 'no', function () { hh.visita = hh.visita === 'no' ? '' : 'no'; self.tocar(); self.pintarHoja(); }, 'lo-vis-no'));
    return caja;
  };
  // ---- Clima por franja: manana / tarde / noche con chips y B/R/M
  PantallaLibro.prototype.panelClima = function (hh) {
    var self = this, caja = h('div', { class: 'lo-panel lo-clima' }, [h('div', { class: 'lo-rotulo', text: 'Clima por franja (sirve para pedir prórrogas). Toca para marcar. B/R/M = Bueno, Regular, Malo para trabajar' })]);
    FRANJAS.forEach(function (fr) {
      var k = fr[0], campo = 'clima' + k, brm = 'brm' + k, actual = climaDe(hh, k);
      if (actual && !txt(hh[campo]).trim()) hh[campo] = actual;   // libro de antes con un solo clima: se pasa a esta franja
      var bloque = h('div', { class: 'lo-franja', 'data-franja': k }, [h('div', { class: 'lo-franja-tit', text: fr[2] + ' ' + fr[1] })]);
      var fila = h('div', { class: 'lo-chips-op' }); bloque.appendChild(fila);
      var enLista = CONDICIONES.some(function (c) { return c[0] === actual; }), otro = self.otroClima[k] || (!!actual && !enLista);
      CONDICIONES.forEach(function (c) { fila.appendChild(chip(c[1] + ' ' + c[0], actual === c[0], function () { hh[campo] = actual === c[0] ? '' : c[0]; self.otroClima[k] = false; self.tocar(); self.pintarHoja(); }, 'lo-cond')); });
      fila.appendChild(chip('Otro…', otro, function () { if (otro) { hh[campo] = ''; self.otroClima[k] = false; } else self.otroClima[k] = true; self.tocar(); self.pintarHoja(); }, 'lo-cond-otro'));
      if (otro) {
        var t = h('input', { type: 'text', class: 'lo-entrada lo-clima-txt', placeholder: 'Clima (corto)', maxlength: 40 }); t.value = enLista ? '' : actual;
        t.addEventListener('input', function () { hh[campo] = t.value; self.tocar(); }); bloque.appendChild(t);
      }
      var fb = h('div', { class: 'lo-chips-op lo-brm' }); bloque.appendChild(fb);
      BRM.forEach(function (b) { fb.appendChild(chip(b[0] + ' ' + b[1], hh[brm] === b[0], function () { hh[brm] = hh[brm] === b[0] ? '' : b[0]; self.tocar(); self.pintarHoja(); }, 'lo-brm-' + b[0])); });
      caja.appendChild(bloque);
    });
    var perdidas = numeroEnStepper(hh.horasPerdidas, 1, 0, function (v) { hh.horasPerdidas = v; self.tocar(); }, 'lo-horas-perdidas', '');
    var nota = h('input', { type: 'text', class: 'lo-entrada lo-nota-clima', placeholder: 'Nota del clima (corta)', maxlength: 120 }); nota.value = hh.notaClima || '';
    nota.addEventListener('input', function () { hh.notaClima = nota.value; self.tocar(); });
    caja.appendChild(h('div', { class: 'lo-franja' }, [h('div', { class: 'lo-franja-tit', text: '⏱ Horas perdidas por el clima' }), perdidas, nota]));
    return caja;
  };
  // ---- Rubros del cronograma programados esa semana: marcar si se trabajo y el avance aproximado
  PantallaLibro.prototype.panelRubros = function (hh) {
    var self = this, det = h('details', { class: 'lo-panel lo-rubros-panel' }), cuerpo = h('div', {});
    var resumen = h('summary', {}); det.appendChild(resumen); det.appendChild(cuerpo);
    resumen.textContent = 'Rubros del cronograma de esta semana (' + hh.rubrosDia.filter(function (r) { return r.trabajado; }).length + ' trabajados de ' + hh.rubrosDia.length + ')';
    hh.rubrosDia.forEach(function (r) {
      var chk = chip((r.trabajado ? '✔ ' : '') + (r.item ? r.item + ' ' : '') + r.nombre, r.trabajado, function () { r.trabajado = !r.trabajado; self.tocar(); self.pintarHoja(); }, 'lo-rubro');
      var av = h('input', { type: 'text', inputmode: 'decimal', class: 'lo-entrada lo-rubro-avance', placeholder: 'avance ' + (r.unidad || '%') }); av.value = r.avance || '';
      av.addEventListener('input', function () { r.avance = av.value; self.tocar(); });
      cuerpo.appendChild(h('div', { class: 'lo-rubro-fila' }, [chk, av]));
    });
    det.open = true;
    return det;
  };
  // ---- Frases rapidas (las mas usadas suben al inicio; se pueden agregar y borrar)
  PantallaLibro.prototype.chipsFrases = function (campo, textarea, hh) {
    var self = this, caja = h('div', { class: 'lo-frases', 'data-frases': campo }), fila = h('div', { class: 'lo-chips-op' });
    var ord = frasesOrdenadas(this.frases), ver = this.frasesTodas ? ord : ord.slice(0, 6);
    caja.appendChild(h('div', { class: 'lo-rotulo', text: 'Frases rápidas (toca para agregar):' })); caja.appendChild(fila);
    ver.forEach(function (fr) {
      fila.appendChild(chip((self.editarFrases ? '✕ ' : '') + fr.t, false, function () {
        if (self.editarFrases) { frasesQuitar(self.frases, fr.t); self.guardarFrases(); self.pintarHoja(); return; }
        hh[campo] = agregarFraseATexto(hh[campo], fr.t); textarea.value = hh[campo]; frasesUsar(self.frases, fr.t); self.guardarFrases(); self.tocar();
      }, 'lo-frase'));
    });
    var mas = h('div', { class: 'lo-chips-op' });
    mas.appendChild(chip(this.frasesTodas ? 'Ver menos' : 'Ver todas (' + ord.length + ')', false, function () { self.frasesTodas = !self.frasesTodas; self.pintarHoja(); }, 'lo-frases-mas'));
    mas.appendChild(chip(this.editarFrases ? 'Listo' : '✎ Editar frases', this.editarFrases, function () { self.editarFrases = !self.editarFrases; self.pintarHoja(); }, 'lo-frases-editar'));
    caja.appendChild(mas);
    if (this.editarFrases) {
      var nueva = h('input', { type: 'text', class: 'lo-entrada lo-frase-nueva', placeholder: 'Escribe tu frase y toca Agregar', maxlength: 100 });
      caja.appendChild(h('div', { class: 'lo-fila' }, [nueva, h('button', { type: 'button', class: 'lo-boton lo-grande lo-frase-agregar', text: 'Agregar', onclick: function () {
        if (!nueva.value.trim()) return; frasesAgregar(self.frases, nueva.value); self.guardarFrases(); self.pintarHoja(); } })]));
    }
    return caja;
  };
  // ---- Equipo y personal del dia: toque grande para «usó», N.º y horas con +/-, nota; agregar, quitar y renombrar (solo hoy o toda la obra)
  PantallaLibro.prototype.preguntarAlcance = function (host, texto, alElegir) {
    host.innerHTML = ''; host.classList.remove('lo-oculto');
    function cerrar() { host.innerHTML = ''; host.classList.add('lo-oculto'); }
    host.appendChild(h('span', { class: 'lo-nota', text: texto + ' ' }));
    [['Solo este día', 'hoy'], ['Toda la obra', 'obra']].forEach(function (a) { host.appendChild(h('button', { type: 'button', class: 'lo-boton lo-chico lo-primario', text: a[0], onclick: function () { cerrar(); alElegir(a[1]); } })); });
    host.appendChild(h('button', { type: 'button', class: 'lo-boton lo-chico', text: 'Cancelar', onclick: cerrar }));
  };
  PantallaLibro.prototype.panelUso = function (hh, t) {
    var self = this, libro = this.libro, K = TIPOS[t].fila, esP = t === 'personal';
    var titulo = esP ? 'Personal en obra' : 'Equipo y maquinaria', det = h('details', { class: 'lo-panel lo-uso-panel' }), cuerpo = h('div', { class: 'lo-uso-cuerpo' });
    var resumen = h('summary', {}); det.appendChild(resumen); det.appendChild(cuerpo);
    function contar() { var vis = hh[K].filter(function (f) { return !f.oculto; }); resumen.textContent = titulo + ' (' + hh[K].filter(filaCuenta).length + ' marcados de ' + vis.length + ')'; }
    function redibujar() { self.pintarHoja(); var d = self.cont.querySelectorAll('.lo-uso-panel')[esP ? 1 : 0]; if (d) d.open = true; }
    hh[K].forEach(function (f) {
      if (f.oculto) return;
      var chk = h('input', { type: 'checkbox', class: 'lo-uso-chk' }); chk.checked = !!f.usado;
      var etq = f.nombre + (esP && f.cargo && claveDe(f.cargo) !== claveDe(f.nombre) ? ' – ' + f.cargo : '') + (f.hoy ? ' · solo hoy' : '');
      var marca = h('label', { class: 'lo-uso-marca' + (f.usado ? ' lo-on' : '') }, [chk, h('span', { class: 'lo-uso-nombre', text: etq })]);
      function marcar() { if (!f.usado) { f.usado = true; chk.checked = true; marca.classList.add('lo-on'); } }
      var num = numeroEnStepper(f.num, 1, 1, function (v) { f.num = v; if (numeroDe(v) !== null) marcar(); self.tocar(); contar(); }, 'lo-uso-num', '1');
      var cant = numeroEnStepper(f.cant, 1, 0, function (v) { f.cant = v; if (numeroDe(v)) marcar(); self.tocar(); contar(); }, 'lo-uso-cant', '');
      var nota = h('input', { type: 'text', class: 'lo-entrada lo-uso-nota', placeholder: 'nota: averiada, sin operador…', maxlength: 120 }); nota.value = f.nota || '';
      var accion = h('div', { class: 'lo-uso-accion lo-oculto' });
      chk.addEventListener('change', function () { f.usado = chk.checked; marca.classList.toggle('lo-on', chk.checked); self.tocar(); contar(); });
      nota.addEventListener('input', function () { f.nota = nota.value; self.tocar(); contar(); });
      var btnNom = h('button', { type: 'button', class: 'lo-boton lo-chico lo-renombrar', text: 'Renombrar', onclick: function () {
        accion.innerHTML = ''; accion.classList.remove('lo-oculto');
        var ent = h('input', { type: 'text', class: 'lo-entrada' }); ent.value = f.nombre; accion.appendChild(ent);
        var aplicar = function (alc) { renombrarFila(libro, hh, t, f, ent.value, alc); self.tocar(); redibujar(); };
        var host = h('div', { class: 'lo-oculto' }); accion.appendChild(host);
        accion.appendChild(h('button', { type: 'button', class: 'lo-boton lo-chico lo-primario lo-cambiar', text: 'Cambiar', onclick: function () {
          if (!ent.value.trim()) return; if (!f.ref) aplicar('hoy'); else self.preguntarAlcance(host, '¿Cambiar el nombre para...?', aplicar); } }));
        accion.appendChild(h('button', { type: 'button', class: 'lo-boton lo-chico', text: 'Cancelar', onclick: function () { accion.innerHTML = ''; accion.classList.add('lo-oculto'); } }));
      } });
      var btnQuitar = h('button', { type: 'button', class: 'lo-boton lo-chico lo-peligro lo-quitar', text: 'Quitar', onclick: function () {
        var aplicar = function (alc) { quitarFila(libro, hh, t, f, alc); self.tocar(); redibujar(); };
        if (!f.ref) aplicar('hoy'); else self.preguntarAlcance(accion, '¿Quitar de...?', aplicar);
      } });
      cuerpo.appendChild(h('div', { class: 'lo-uso' }, [marca,
        h('div', { class: 'lo-uso-num-caja' }, [h('span', { class: 'lo-mini', text: 'N.º' }), num]), h('div', { class: 'lo-uso-cant-caja' }, [h('span', { class: 'lo-mini', text: 'Horas' }), cant]),
        nota, h('div', { class: 'lo-uso-botones' }, [btnNom, btnQuitar]), accion]));
    });
    if (!cuerpo.firstChild) cuerpo.appendChild(h('span', { class: 'lo-nota', text: 'La lista está vacía. Agrega abajo lo que se usó.' }));
    var nom = h('input', { type: 'text', class: 'lo-entrada lo-uso-nuevo-nombre', placeholder: esP ? 'Nombre o cargo (ej. Albañil)' : 'Máquina (ej. Retroexcavadora)' });
    var uni = h('input', { type: 'text', class: 'lo-entrada lo-uso-extra', placeholder: esP ? 'Cargo (opcional)' : 'Unidad (opcional)' });
    var host = h('div', { class: 'lo-uso-accion lo-oculto' });
    var agregarBtn = h('button', { type: 'button', class: 'lo-boton lo-grande lo-primario lo-agregar', text: esP ? 'Agregar persona' : 'Agregar máquina', onclick: function () {
      if (!nom.value.trim()) { self.mensaje('Escribe el nombre primero.', true); return; }
      self.preguntarAlcance(host, '¿Agregar para...?', function (alc) {
        var extra = esP ? { cargo: uni.value } : { unidad: uni.value }, f = agregarFila(libro, hh, t, nom.value, extra, alc);
        if (f) f.usado = true; self.tocar(); redibujar(); });
    } });
    cuerpo.appendChild(h('div', { class: 'lo-uso lo-uso-nuevo' }, [nom, uni, agregarBtn, host]));
    contar(); det.open = hh[K].some(filaCuenta) || hh[K].length <= 12;
    return det;
  };
  PantallaLibro.prototype.barraPad = function (pad, conColor) {
    var self = this, barra = h('div', { class: 'lo-barra' });
    if (conColor) {
      [['#111111', 'Negro'], ['#1f4fd6', 'Azul'], ['#c0392b', 'Rojo']].forEach(function (c) {
        barra.appendChild(h('button', { type: 'button', class: 'lo-color', style: 'background:' + c[0], title: c[1], 'aria-label': c[1], onclick: function () { pad.color = c[0]; } }));
      });
      barra.appendChild(h('button', { type: 'button', class: 'lo-boton', text: 'Fino', onclick: function () { pad.grosor = 2; } }));
      barra.appendChild(h('button', { type: 'button', class: 'lo-boton', text: 'Grueso', onclick: function () { pad.grosor = 6; } }));
    }
    barra.appendChild(h('button', { type: 'button', class: 'lo-boton', text: 'Deshacer', onclick: function () { pad.deshacer(); } }));
    barra.appendChild(h('button', { type: 'button', class: 'lo-boton', text: 'Borrar', onclick: function () { pad.borrar(); } }));
    return barra;
  };
  PantallaLibro.prototype.panelCroquis = function (hh) {
    var self = this, cv = h('canvas', { class: 'lo-lienzo lo-croquis' });
    var pad = new Pad(cv, { ancho: 800, alto: 500, grosor: 3, alCambiar: function (p) { hh.croquis = p.exportar(); self.tocar(); } });
    pad.cargar(hh.croquis); this.pads.croquis = pad;
    return h('div', { class: 'lo-panel' }, [h('div', { class: 'lo-rotulo', text: 'Croquis (dibuja con el dedo o el lápiz)' }), cv, this.barraPad(pad, true)]);
  };
  PantallaLibro.prototype.panelFotos = function (hh) {
    var self = this, lista = h('div', { class: 'lo-fotos' });
    function pintar() {
      lista.innerHTML = '';
      hh.fotos.forEach(function (f, i) {
        lista.appendChild(h('div', { class: 'lo-foto' }, [h('img', { src: f.d, alt: 'Foto ' + (i + 1) }),
          h('button', { type: 'button', class: 'lo-boton lo-chico', text: 'Quitar', onclick: function () { hh.fotos.splice(i, 1); self.tocar(); pintar(); } })]));
      });
      if (!hh.fotos.length) lista.appendChild(h('span', { class: 'lo-nota', text: 'Sin fotos.' }));
    }
    var entrada = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'lo-oculto' });
    entrada.addEventListener('change', function () {
      var archivos = Array.prototype.slice.call(entrada.files || []);
      archivos.reduce(function (p, a) {
        return p.then(function () { return reducirImagen(a, 1280, 0.72).then(function (r) { hh.fotos.push(r); }, function (e) { self.mensaje(e.message, true); }); });
      }, Promise.resolve()).then(function () { entrada.value = ''; self.tocar(); pintar(); });
    });
    pintar();
    return h('div', { class: 'lo-panel' }, [h('div', { class: 'lo-rotulo', text: 'Fotos del día (se reducen para que no pesen)' }), lista, entrada,
      h('button', { type: 'button', class: 'lo-boton', text: 'Agregar fotos', onclick: function () { entrada.click(); } })]);
  };
  PantallaLibro.prototype.panelFirmas = function (hh) {
    var self = this, caja = h('div', { class: 'lo-panel' }, [h('div', { class: 'lo-rotulo', text: 'Firmas (con el dedo; o déjalas en blanco y firma a mano al imprimir)' })]);
    [['contratista', 'Residente / Contratista'], ['fiscalizador', 'Fiscalización']].forEach(function (par) {
      var cv = h('canvas', { class: 'lo-lienzo lo-firma-lienzo' });
      var pad = new Pad(cv, { ancho: 600, alto: 220, grosor: 3, alCambiar: function (p) { var e = p.exportar(); hh.firmas[par[0]] = e ? { d: e.d, w: e.w, h: e.h } : null; self.tocar(); } });
      pad.cargar(hh.firmas[par[0]]); self.pads[par[0]] = pad;
      caja.appendChild(h('div', { class: 'lo-firma-bloque' }, [h('div', { class: 'lo-etiqueta-firma', text: par[1] }), cv, self.barraPad(pad, false)]));
    });
    return caja;
  };
  // ---- Sacar el libro: formato (ETR o el de la entidad), Excel, imprimir, copia para la oficina
  PantallaLibro.prototype.formatoActual = function () { var id = this.ajustes.formato; return FORMATOS[id] ? id : 'etr'; };
  PantallaLibro.prototype.panelExportar = function () {
    var self = this, libro = this.libro, caja = h('div', { class: 'lo-panel lo-exportar' });
    caja.appendChild(h('div', { class: 'lo-rotulo', text: 'Sacar el libro — formato (se recuerda el último que usaste):' }));
    var fm = h('div', { class: 'lo-chips-op lo-formatos' }); caja.appendChild(fm);
    Object.keys(FORMATOS).forEach(function (id) {
      var c = chip(FORMATOS[id].nombre, self.formatoActual() === id, function () { self.ajustes.formato = id; self.guardarAjustes(); Array.prototype.forEach.call(fm.children, function (x) { x.classList.remove('lo-on'); }); c.classList.add('lo-on'); }, 'lo-formato lo-formato-' + id);
      fm.appendChild(c);
    });
    function accion(texto, fn) {
      return h('button', { type: 'button', class: 'lo-boton lo-grande', text: texto, onclick: function () {
        self.guardarPads(); self.pendiente = true; self.guardarYa().then(function () { return fn(); }).then(function (como) { if (como === 'cancelado') self.mensaje('Cancelado.'); else self.mensaje('Listo (' + texto + ').'); },
          function (e) { self.mensaje('No se pudo: ' + (e && e.message ? e.message : e), true); });
      } });
    }
    var uno = function () { return self.hojaActual() ? [self.fecha] : []; }, F = function () { return FORMATOS[self.formatoActual()]; };
    caja.appendChild(accion('Excel de todo el libro (.xlsx)', function () { return entregarArchivo(nombreArchivo(libro, 'xlsx'), F().xlsx(libro, null), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', self.opciones); }));
    caja.appendChild(accion('Excel solo de este día', function () {
      if (!uno().length) return Promise.reject(new Error('Este día no tiene hoja.'));
      return entregarArchivo(nombreArchivo(libro, 'xlsx', self.fecha), F().xlsx(libro, uno()), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', self.opciones); }));
    caja.appendChild(accion('Imprimir / PDF de este día', function () { if (!uno().length) return Promise.reject(new Error('Este día no tiene hoja.')); return imprimirHojas(libro, uno(), self.opciones, F()); }));
    caja.appendChild(accion('Imprimir / PDF de todo el libro', function () { return imprimirHojas(libro, null, self.opciones, F()); }));
    caja.appendChild(accion('Copia para la oficina (.etrlibro)', function () { return entregarArchivo(nombreArchivo(libro, 'etrlibro'), serializar(libro), 'application/json', self.opciones); }));
    caja.appendChild(h('p', { class: 'lo-nota', text: 'La copia .etrlibro es la que se manda a la oficina: el programa junta los libros de varios celulares por fecha. Lo que se escribe es lo mismo en todos los formatos; solo cambia cómo sale impreso.' }));
    return caja;
  };
  // ---- Resumen de clima para prórroga
  PantallaLibro.prototype.panelResumen = function () {
    var self = this, libro = this.libro, det = h('details', { class: 'lo-panel lo-prorroga' });
    det.appendChild(h('summary', { text: 'Resumen de clima para prórroga' }));
    var hojas = ordenarHojas(libro.hojas), d0 = h('input', { type: 'date', class: 'lo-entrada lo-pr-desde' }), d1 = h('input', { type: 'date', class: 'lo-entrada lo-pr-hasta' }), out = h('div', { class: 'lo-pr-salida' });
    d0.value = hojas.length ? hojas[0].fecha : self.fecha; d1.value = hojas.length ? hojas[hojas.length - 1].fecha : self.fecha;
    function calcular() { self.guardarPads(); self.resumen = resumenClima(libro, d0.value, d1.value); out.innerHTML = htmlResumenClima(libro, self.resumen); }
    det.appendChild(h('div', { class: 'lo-fila' }, [h('span', { class: 'lo-rotulo', text: 'Del' }), d0, h('span', { class: 'lo-rotulo', text: 'al' }), d1]));
    det.appendChild(h('div', { class: 'lo-fila' }, [
      h('button', { type: 'button', class: 'lo-boton lo-grande lo-primario lo-pr-calcular', text: 'Calcular', onclick: calcular }),
      h('button', { type: 'button', class: 'lo-boton lo-grande lo-pr-excel', text: 'Excel', onclick: function () { calcular(); entregarArchivo('ResumenClima_' + nombreSeguro(libro.obra.obra, libro.cod || 'obra').replace(/ /g, '_') + '.xlsx', construirXlsx(libro, { soloResumen: self.resumen }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', self.opciones).then(function () { self.mensaje('Resumen guardado en Excel.'); }); } }),
      h('button', { type: 'button', class: 'lo-boton lo-grande lo-pr-imprimir', text: 'Imprimir', onclick: function () { calcular(); imprimirHtmlSuelto(htmlResumenClima(libro, self.resumen), self.opciones); } })]));
    det.appendChild(h('p', { class: 'lo-nota', text: AVISO_PRORROGA })); det.appendChild(out);
    return det;
  };
  PantallaLibro.prototype.exportarXlsx = function (fechas, formato) { return (FORMATOS[formato || this.formatoActual()] || FORMATOS.etr).xlsx(this.libro, fechas || null); };
  PantallaLibro.prototype.exportarEtrLibro = function () { this.guardarPads(); return serializar(this.libro); };
  PantallaLibro.prototype.cerrar = function () {
    this.guardarPads(); this.pendiente = true; var p = this.guardarYa();
    clearInterval(this.reloj); clearTimeout(this.reintento); clearTimeout(this.temporizador);
    if (global.removeEventListener) { global.removeEventListener('pagehide', this.alSalir); global.removeEventListener('beforeunload', this.antesDeSalir); }
    if (global.document) document.removeEventListener('visibilitychange', this.alOcultar);
    this.cont.innerHTML = ''; return p;
  };

  // ------------------------------------------------------------------------------------------------ FORMATOS DE LAS ENTIDADES (definiciones)
  // Una definicion (formatos\*.json, hecha con extraer_formato.py a partir del Excel de ejemplo de la entidad) dice la FORMA de la hoja (anchos, altos, combinadas,
  // bordes, letras, logo) y DONDE va cada dato (campos, bloques de texto, listas de maquinas/personal, clima, firmas). Este interprete la llena con el contenido comun del dia.
  function colLetraN(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
  function serialExcel(iso) { return Math.round((Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 86400000); }
  function fechaComoISO(t) {
    t = txt(t).trim(); var m;
    if (esFechaISO(t)) return t;
    if ((m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(t))) { var iso = m[3] + '-' + pad2(+m[2]) + '-' + pad2(+m[1]); return esFechaISO(iso) ? iso : null; }
    return null;
  }
  function partirLineas(texto, maxCar) {
    var res = [];
    txt(texto).split(/\r?\n/).forEach(function (p) {
      p = p.replace(/\s+$/, '');
      if (!p) { res.push(''); return; }
      while (p.length > maxCar) {
        var corte = p.lastIndexOf(' ', maxCar); if (corte < maxCar * 0.5) corte = maxCar;
        res.push(p.slice(0, corte).replace(/\s+$/, '')); p = p.slice(corte).replace(/^\s+/, '');
      }
      res.push(p);
    });
    while (res.length && res[res.length - 1] === '') res.pop();
    return res;
  }
  // El contenido COMUN del dia visto por un formato de entidad
  function contenidoParaFormato(libro, h) {
    var o = libro.obra || {};
    var usos = function (K) { return (h[K] || []).filter(filaCuenta).map(function (f) {
      var n = numeroDe(f.num); if (n === null) n = f.usado ? 1 : null;
      var horas = txt(f.cant).trim();
      return { nombre: f.nombre + (horas ? ' (' + horas + ' h)' : ''), num: n, crudo: f }; }); };
    var eq = usos('equipo'), pe = usos('personalLista');
    var trabajos = txt(h.descripcion).trim();
    var rubs = (h.rubrosDia || []).filter(function (r) { return r.trabajado || txt(r.avance).trim(); }).map(function (r) { return 'Se trabajó en: ' + (r.item ? r.item + ' ' : '') + r.nombre + (txt(r.avance).trim() ? ' — avance: ' + r.avance + (r.unidad ? ' ' + r.unidad : '') : '') + '.'; });
    if (rubs.length) trabajos = (trabajos ? trabajos + '\n' : '') + rubs.join('\n');
    var obs = [];
    if (h.trabajado === 'no') obs.push('No se trabajó' + (motivoTexto(h) ? ': ' + motivoTexto(h) : '') + '.');
    if (txt(h.horasPerdidas).trim() || txt(h.notaClima).trim()) obs.push('Horas perdidas por clima: ' + (txt(h.horasPerdidas).trim() || '0') + (txt(h.notaClima).trim() ? '. ' + txt(h.notaClima).trim() : '.'));
    if (txt(h.observaciones).trim()) obs.push(txt(h.observaciones).trim());
    eq.concat(pe).forEach(function (x) { if (txt(x.crudo.nota).trim()) obs.push((pe.indexOf(x) >= 0 ? 'Personal' : 'Equipo') + ' — ' + x.crudo.nombre + ': ' + txt(x.crudo.nota).trim() + '.'); });
    if (txt(h.personal).trim()) obs.push('Personal: ' + txt(h.personal).trim());
    return {
      obra: o, fecha: h.fecha, bloques: { trabajos: trabajos, ordenes: txt(h.ordenes).trim(), observaciones: obs.join('\n'), autorizaciones: '', visitas: h.visita === 'si' ? 'Hubo visita de la fiscalización al proyecto.' : '' },
      clima: { M: textoFranja(h, 'M'), T: textoFranja(h, 'T'), N: textoFranja(h, 'N'), bM: brmDe(h, 'M'), bT: brmDe(h, 'T'), bN: brmDe(h, 'N') },
      listas: { equipo: eq, personal: pe }, firmas: h.firmas || {}, hoja: h
    };
  }
  function valorCampo(id, c, def) {
    var o = c.obra, t = id.split('.');
    if (t[0] === 'obra') return txt(o[t[1]]);
    if (t[0] === 'dia') {
      var iso = c.fecha;
      if (t[1] === 'fechaLarga') return { fecha: iso };
      if (t[1] === 'mes') return MESES[+iso.slice(5, 7) - 1].toUpperCase();
      if (t[1] === 'anio') return +iso.slice(0, 4);
      if (t[1] === 'dia') return +iso.slice(8, 10);
      if (t[1] === 'fecha') return { fecha: iso };
    }
    return '';
  }
  // -> modelo neutro de la hoja llena: {celdas:{'r,c':{v,tipo,est,nf}}, mezclas, anchos, altos, imgs, extra:{...lo que no cupo}}
  function renderFormato(def, libro, h) {
    var c = contenidoParaFormato(libro, h), cel = {}, extra = { texto: [], listas: [] }, imgs = [];
    def.celdas.forEach(function (x) { cel[x[0] + ',' + x[1]] = { r: x[0], c: x[1], est: x[2], v: x[3] === null || x[3] === undefined ? '' : x[3], tipo: 's', nf: null }; });
    function poner(r, col, v, estHint, nf) {
      var k = r + ',' + col, ce = cel[k] || (cel[k] = { r: r, c: col, est: estHint === undefined ? null : estHint, v: '', tipo: 's', nf: null });
      if (v !== null && typeof v === 'object' && v.fecha) { ce.v = serialExcel(v.fecha); ce.tipo = 'n'; ce.nf = nf || 'dd/mm/yyyy'; }
      else if (typeof v === 'number') { ce.v = v; ce.tipo = 'n'; if (nf) ce.nf = nf; }
      else { ce.v = txt(v); ce.tipo = 's'; }
    }
    (def.campos || []).forEach(function (f) {
      var v = valorCampo(f.id, c, def), nf = null;
      if (f.fmt === 'moneda') { var n = numeroDe(String(v).replace(/[$\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '')); if (n !== null) { v = n; nf = '"$"#,##0.00'; } }
      else if (f.fmt === 'fecha') { var iso = fechaComoISO(v); if (iso) { v = { fecha: iso }; nf = 'dd/mm/yyyy'; } }
      else if (f.fmt === 'fechaLarga') nf = 'dddd\\ d';
      poner(f.r, f.c, v, f.estilo, nf);
    });
    (def.bloques || []).forEach(function (b) {
      var lineas = partirLineas(c.bloques[b.id], b.maxCar || 100);
      b.filas.forEach(function (r, i) { var tx = lineas[i]; if (i === b.filas.length - 1 && lineas.length > b.filas.length) tx = (tx || '').slice(0, Math.max(0, (b.maxCar || 100) - 24)) + ' …(sigue en el anexo)'; poner(r, b.c, tx || ''); });
      if (lineas.length > b.filas.length) extra.texto.push({ id: b.id, texto: c.bloques[b.id] });
    });
    (def.listas || []).forEach(function (l) {
      var items = c.listas[l.id] || [];
      l.slots.forEach(function (s, i) { var it = items[i]; poner(s[0], s[1], it ? it.nombre : ''); poner(s[0], s[2], it && it.num !== null ? it.num : ''); });
      if (items.length > l.slots.length) extra.listas.push({ id: l.id, items: items.slice(l.slots.length) });
    });
    var modo = def.climaModo;
    Object.keys(def.clima || {}).forEach(function (k) {
      var p = def.clima[k]; poner(p[0], p[1], modo === 'brm' ? c.clima['b' + k] : c.clima[k]);
    });
    var imagenes = (def.imagenes || def.imgs || []).slice();
    imagenes.forEach(function (im) { var li = imagenLista(im); if (li) imgs.push({ r: im.r, c: im.c, w: im.w, h: im.h, img: li, nombre: 'Logo', off: im.ox || 0, offY: im.oy || 0 }); });
    (def.firmas || []).forEach(function (f) { var rec = c.firmas[f.id]; var li = rec ? imagenLista(rec) : null; if (li) { var t = ajustar(li.w, li.h, f.w, f.h); imgs.push({ r: f.r, c: f.c, w: t.w, h: t.h, img: li, nombre: 'Firma ' + f.id, off: 2 }); } });
    return { celdas: cel, imgs: imgs, extra: extra, contenido: c };
  }
  function anchoPx(def, col) { var w = def.hoja.anchos[String(col)]; return Math.round((w === undefined ? 8.43 : w) * 7 + 5); }
  function altoPt(def, fila) { var a = def.hoja.altos[String(fila)]; return a === undefined ? def.hoja.altoDef : a; }

  // ---- Excel de una definicion
  var NF_ID = {};
  function EstiloXlsx() { this.fuentes = []; this.rellenos = []; this.bordes = []; this.nfs = []; this.xfs = []; this.mapa = {}; this.fm = {}; this.rm = {}; this.bm = {}; this.nm = {}; this.agregarXf({}, null); }
  EstiloXlsx.prototype.idx = function (lista, mapa, clave, xml) { if (mapa[clave] === undefined) { mapa[clave] = lista.length; lista.push(xml); } return mapa[clave]; };
  EstiloXlsx.prototype.agregarXf = function (e, nf) {
    e = e || {}; var k = JSON.stringify([e, nf]); if (this.mapa[k] !== undefined) return this.mapa[k];
    var f = e.f || {}, fx = '<font>' + (f.b ? '<b/>' : '') + (f.i ? '<i/>' : '') + '<sz val="' + (f.s || 11) + '"/>' + (f.c ? '<color rgb="' + f.c + '"/>' : '') + '<name val="' + xmlEsc(f.n || 'Calibri') + '"/></font>';
    var fi = this.idx(this.fuentes, this.fm, fx, fx);
    var rx = e.r ? '<fill><patternFill patternType="solid"><fgColor rgb="' + e.r + '"/><bgColor indexed="64"/></patternFill></fill>' : '<fill><patternFill patternType="none"/></fill>';
    var ri = this.idx(this.rellenos, this.rm, rx, rx); if (this.rellenos.length === 1) { this.rellenos.push('<fill><patternFill patternType="gray125"/></fill>'); this.rm['gray'] = 1; ri = this.rm[rx]; }
    var b = e.b || {}; function lado(n, v) { return v ? '<' + n + ' style="' + v + '"><color auto="1"/></' + n + '>' : '<' + n + '/>'; }
    var bx = '<border>' + lado('left', b.left) + lado('right', b.right) + lado('top', b.top) + lado('bottom', b.bottom) + '<diagonal/></border>';
    var bi = this.idx(this.bordes, this.bm, bx, bx);
    var nid = 0; if (nf) { if (nf === 'General') nid = 0; else { if (this.nm[nf] === undefined) { this.nm[nf] = 164 + this.nfs.length; this.nfs.push('<numFmt numFmtId="' + this.nm[nf] + '" formatCode="' + xmlEsc(nf) + '"/>'); } nid = this.nm[nf]; } }
    var a = e.a || {}, al = (a.h || a.v || a.w) ? '<alignment' + (a.h ? ' horizontal="' + a.h + '"' : '') + (a.v ? ' vertical="' + (a.v === 'center' ? 'center' : a.v) + '"' : '') + (a.w ? ' wrapText="1"' : '') + '/>' : '';
    var xf = '<xf numFmtId="' + nid + '" fontId="' + fi + '" fillId="' + ri + '" borderId="' + bi + '" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1"' + (al ? ' applyAlignment="1">' + al + '</xf>' : '/>');
    this.xfs.push(xf); this.mapa[k] = this.xfs.length - 1; return this.mapa[k];
  };
  EstiloXlsx.prototype.xml = function () {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + (this.nfs.length ? '<numFmts count="' + this.nfs.length + '">' + this.nfs.join('') + '</numFmts>' : '') +
      '<fonts count="' + this.fuentes.length + '">' + this.fuentes.join('') + '</fonts><fills count="' + this.rellenos.length + '">' + this.rellenos.join('') + '</fills><borders count="' + this.bordes.length + '">' + this.bordes.join('') + '</borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="' + this.xfs.length + '">' + this.xfs.join('') + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  };
  function estiloDef(def, i) { var e = def.estilos[i]; if (!e) return {}; return { f: e.f, r: e.r, b: e.b, a: e.a }; }
  var EST_ANEXO_TIT = { f: { n: 'Cambria', s: 12, b: 1 }, r: 'FFE8EEEA', b: { left: 'thin', right: 'thin', top: 'thin', bottom: 'thin' }, a: { v: 'center' } };
  var EST_ANEXO_TXT = { f: { n: 'Cambria', s: 10 }, b: { left: 'thin', right: 'thin', top: 'thin', bottom: 'thin' }, a: { v: 'top', w: 1 } };

  // el anexo (lo que no cupo en la hoja de la entidad + croquis y fotos) se arma con el mismo Lienzo del formato ETR, pero con estilos propios
  function construirXlsxDef(def, libro, fechas) {
    var hojas = ordenarHojas(libro.hojas, fechas);
    if (!hojas.length) { var v = hojaVacia(''); v.fecha = 'Libro'; hojas = [v]; }
    var estilos = new EstiloXlsx(), tabla = new TablaTextos(), archivos = [], usados = {}, nombres = [], sobre = [], tiposImg = {}, nMedia = 0, nDib = 0, definidos = [], hojaN = 0;
    function agregarHoja(nombre, filasXml, ancho, merges, imgs, area, primera) {
      hojaN++; var n = hojaN, conDib = imgs.length > 0;
      var xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
        '<sheetViews><sheetView showGridLines="0"' + (primera ? ' tabSelected="1"' : '') + ' workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="' + def.hoja.altoDef + '"/>' + ancho + '<sheetData>' + filasXml + '</sheetData>' +
        (merges.length ? '<mergeCells count="' + merges.length + '">' + merges.map(function (m) { return '<mergeCell ref="' + colLetraN(m[1]) + m[0] + ':' + colLetraN(m[3]) + m[2] + '"/>'; }).join('') + '</mergeCells>' : '') +
        '<pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="' + (def.hoja.orientacion || 'portrait') + '" fitToWidth="1" fitToHeight="1"/>' + (conDib ? '<drawing r:id="rId1"/>' : '') + '</worksheet>';
      archivos.push({ name: 'xl/worksheets/sheet' + n + '.xml', data: utf8(xml) });
      nombres.push(nombreHoja(nombre, usados));
      sobre.push('<Override PartName="/xl/worksheets/sheet' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>');
      if (area) definidos.push('<definedName name="_xlnm.Print_Area" localSheetId="' + (n - 1) + '">\'' + nombres[n - 1].replace(/'/g, "''") + '\'!$' + colLetraN(area[1]) + '$' + area[0] + ':$' + colLetraN(area[3]) + '$' + area[2] + '</definedName>');
      if (conDib) {
        nDib++; var rels = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'];
        imgs.forEach(function (im, k) { nMedia++; tiposImg[im.img.ext] = im.img.mime; archivos.push({ name: 'xl/media/image' + nMedia + '.' + im.img.ext, data: im.img.bytes }); rels.push('<Relationship Id="rId' + (k + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image' + nMedia + '.' + im.img.ext + '"/>'); });
        rels.push('</Relationships>');
        // xmlDibujo espera columnas base 0 y filas base 1 (como el Lienzo)
        archivos.push({ name: 'xl/drawings/drawing' + nDib + '.xml', data: utf8(xmlDibujo(imgs.map(function (im) { return { c: im.c - 1, r: im.r, offX: im.off || 0, offY: im.offY, w: im.w, h: im.h, nombre: im.nombre }; }))) });
        archivos.push({ name: 'xl/drawings/_rels/drawing' + nDib + '.xml.rels', data: utf8(rels.join('')) });
        archivos.push({ name: 'xl/worksheets/_rels/sheet' + n + '.xml.rels', data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing' + nDib + '.xml"/></Relationships>') });
        sobre.push('<Override PartName="/xl/drawings/drawing' + nDib + '.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>');
      }
    }
    hojas.forEach(function (h, i) {
      var m = renderFormato(def, libro, h), area = def.hoja.area, filas = {};
      Object.keys(m.celdas).forEach(function (k) { var c = m.celdas[k]; (filas[c.r] = filas[c.r] || []).push(c); });
      var xmlFilas = [];
      Object.keys(filas).map(Number).sort(function (a, b) { return a - b; }).forEach(function (r) {
        var ht = def.hoja.altos[String(r)], cs = filas[r].sort(function (a, b) { return a.c - b.c; });
        xmlFilas.push('<row r="' + r + '"' + (ht ? ' ht="' + ht + '" customHeight="1"' : '') + '>' + cs.map(function (c) {
          var xf = estilos.agregarXf(c.est === null ? {} : estiloDef(def, c.est), c.nf), ref = colLetraN(c.c) + r;
          if (c.tipo === 'n') return '<c r="' + ref + '" s="' + xf + '"><v>' + c.v + '</v></c>';
          if (c.v === '' || c.v === null) return '<c r="' + ref + '" s="' + xf + '"/>';
          return '<c r="' + ref + '" s="' + xf + '" t="s"><v>' + tabla.ind(String(c.v)) + '</v></c>';
        }).join('') + '</row>');
      });
      var anchos = '<cols>' + Object.keys(def.hoja.anchos).map(Number).sort(function (a, b) { return a - b; }).map(function (c) { return '<col min="' + c + '" max="' + c + '" width="' + def.hoja.anchos[c] + '" customWidth="1"/>'; }).join('') + '</cols>';
      agregarHoja(h.fecha || 'Libro', xmlFilas.join(''), anchos, def.hoja.mezclas, m.imgs, area, i === 0);
      // ---- anexo: lo que no cupo + croquis + fotos
      var fotos = (h.fotos || []).filter(function (f) { return imagenLista(f); }), croq = h.croquis && imagenLista(h.croquis);
      if (m.extra.texto.length || m.extra.listas.length || fotos.length || croq) {
        var r = 1, filasA = {}, imgsA = [];
        function celdaA(r, c, v, est) { (filasA[r] = filasA[r] || []).push({ c: c, v: v, est: est }); }
        function bloqueA(titulo, texto) { celdaA(r, 1, titulo, EST_ANEXO_TIT); for (var c = 2; c <= 8; c++) celdaA(r, c, '', EST_ANEXO_TIT); mA.push([r, 1, r, 8]); r++; partirLineas(texto, 95).forEach(function (ln) { celdaA(r, 1, ln, EST_ANEXO_TXT); for (var c = 2; c <= 8; c++) celdaA(r, c, '', EST_ANEXO_TXT); mA.push([r, 1, r, 8]); r++; }); r++; }
        var mA = [], ids = { trabajos: 'TRABAJOS REALIZADOS (completo)', ordenes: 'ÓRDENES / INSTRUCCIONES (completo)', observaciones: 'OBSERVACIONES (completo)', autorizaciones: 'AUTORIZACIONES', visitas: 'VISITAS' };
        celdaA(r, 1, 'ANEXO del ' + fechaLarga(h.fecha) + ' — lo que no cupo en la hoja de la entidad', { f: { n: 'Cambria', s: 12, b: 1 } }); r += 2;
        m.extra.texto.forEach(function (t) { bloqueA(ids[t.id] || t.id, t.texto); });
        m.extra.listas.forEach(function (l) { bloqueA((l.id === 'equipo' ? 'EQUIPOS' : 'PERSONAL') + ' (no cupieron en la hoja)', l.items.map(function (x) { return x.nombre + (x.num !== null ? ' — N.º ' + x.num : ''); }).join('\n')); });
        if (croq) { celdaA(r, 1, 'CROQUIS', EST_ANEXO_TIT); for (var c = 2; c <= 8; c++) celdaA(r, c, '', EST_ANEXO_TIT); mA.push([r, 1, r, 8]); r++; var t = ajustar(croq.w, croq.h, 640, 420); imgsA.push({ r: r, c: 1, w: t.w, h: t.h, img: croq, nombre: 'Croquis', off: 4 }); r += Math.ceil(t.h / 20) + 2; }
        if (fotos.length) { celdaA(r, 1, 'FOTOS', EST_ANEXO_TIT); for (var c2 = 2; c2 <= 8; c2++) celdaA(r, c2, '', EST_ANEXO_TIT); mA.push([r, 1, r, 8]); r++; for (var k = 0; k < fotos.length; k += 2) { var a = imagenLista(fotos[k]), b = k + 1 < fotos.length ? imagenLista(fotos[k + 1]) : null, ta = ajustar(a.w, a.h, 300, 300), tb = b ? ajustar(b.w, b.h, 300, 300) : { h: 0 };
          imgsA.push({ r: r, c: 1, w: ta.w, h: ta.h, img: a, nombre: 'Foto ' + (k + 1), off: 4 }); if (b) imgsA.push({ r: r, c: 5, w: tb.w, h: tb.h, img: b, nombre: 'Foto ' + (k + 2), off: 4 }); r += Math.ceil(Math.max(ta.h, tb.h) / 20) + 1; } }
        var xmlA = Object.keys(filasA).map(Number).sort(function (a, b) { return a - b; }).map(function (rr) {
          return '<row r="' + rr + '">' + filasA[rr].sort(function (a, b) { return a.c - b.c; }).map(function (c) { var xf = estilos.agregarXf(c.est, null), ref = colLetraN(c.c) + rr; return c.v === '' ? '<c r="' + ref + '" s="' + xf + '"/>' : '<c r="' + ref + '" s="' + xf + '" t="s"><v>' + tabla.ind(String(c.v)) + '</v></c>'; }).join('') + '</row>'; }).join('');
        agregarHoja(h.fecha + ' anexo', xmlA, '<cols><col min="1" max="8" width="13" customWidth="1"/></cols>', mA, imgsA, null, false);
      }
    });
    var ss = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="' + tabla.total + '" uniqueCount="' + tabla.lista.length + '">'];
    tabla.lista.forEach(function (t) { ss.push('<si><t xml:space="preserve">' + xmlEsc(t) + '</t></si>'); }); ss.push('</sst>');
    var ct = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'];
    Object.keys(tiposImg).forEach(function (e) { ct.push('<Default Extension="' + e + '" ContentType="' + tiposImg[e] + '"/>'); });
    ct.push('<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>');
    ct = ct.concat(sobre); ct.push('</Types>');
    var wb = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>'];
    var wrel = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'];
    nombres.forEach(function (nm, i) { wb.push('<sheet name="' + xmlEsc(nm.slice(0, 31)) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'); wrel.push('<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'); });
    wb.push('</sheets>' + (definidos.length ? '<definedNames>' + definidos.join('') + '</definedNames>' : '') + '</workbook>');
    wrel.push('<Relationship Id="rId' + (nombres.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId' + (nombres.length + 2) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>');
    return crearZip([{ name: '[Content_Types].xml', data: utf8(ct.join('')) },
      { name: '_rels/.rels', data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') },
      { name: 'xl/workbook.xml', data: utf8(wb.join('')) }, { name: 'xl/_rels/workbook.xml.rels', data: utf8(wrel.join('')) },
      { name: 'xl/styles.xml', data: utf8(estilos.xml()) }, { name: 'xl/sharedStrings.xml', data: utf8(ss.join('')) }].concat(archivos));
  }

  // ---- HTML imprimible de una definicion (la misma hoja de la entidad, para imprimir desde el celular)
  function htmlHojaDef(def, libro, h) {
    var m = renderFormato(def, libro, h), area = def.hoja.area, r1 = area[0], c1 = area[1], r2 = area[2], c2 = area[3];
    var cubierto = {}, inicio = {};
    def.hoja.mezclas.forEach(function (z) { inicio[z[0] + ',' + z[1]] = z; for (var r = z[0]; r <= z[2]; r++) for (var c = z[1]; c <= z[3]; c++) if (r !== z[0] || c !== z[1]) cubierto[r + ',' + c] = 1; });
    function bordeCss(e) { var b = (e && e.b) || {}; function lado(n, v) { return v ? 'border-' + n + ':' + (v === 'medium' || v === 'thick' ? '2px' : '1px') + ' solid #000;' : ''; } return lado('left', b.left) + lado('right', b.right) + lado('top', b.top) + lado('bottom', b.bottom); }
    var x = ['<section class="lo-pag lo-ent"><div style="position:relative;display:inline-block"><table style="border-collapse:collapse;table-layout:fixed;width:' + sumaAnchos() + 'px"><colgroup>'];
    function sumaAnchos() { var s = 0; for (var c = c1; c <= c2; c++) s += anchoPx(def, c); return s; }
    for (var c = c1; c <= c2; c++) x.push('<col style="width:' + anchoPx(def, c) + 'px">');
    x.push('</colgroup>');
    for (var r = r1; r <= r2; r++) {
      x.push('<tr style="height:' + Math.round(altoPt(def, r) * 1.333) + 'px">');
      for (var cc = c1; cc <= c2; cc++) {
        var k = r + ',' + cc; if (cubierto[k]) continue;
        var ce = m.celdas[k], e = ce && ce.est !== null && ce.est !== undefined ? def.estilos[ce.est] : null, z = inicio[k], f = (e && e.f) || {}, a = (e && e.a) || {};
        var estilo = 'padding:0 2px;overflow:hidden;' + bordeCss(e) + (e && e.r ? 'background:#' + e.r.slice(2) + ';' : '') + 'font-family:' + (f.n || 'Calibri') + ',serif;font-size:' + (f.s || 10) + 'pt;' + (f.b ? 'font-weight:bold;' : '') + (f.i ? 'font-style:italic;' : '') +
          'text-align:' + (a.h === 'center' ? 'center' : a.h === 'right' ? 'right' : 'left') + ';vertical-align:' + (a.v === 'center' ? 'middle' : a.v === 'bottom' ? 'bottom' : a.v === 'top' ? 'top' : 'bottom') + ';' + (a.w ? 'white-space:normal;' : 'white-space:nowrap;');
        var valor = ce ? ce.v : ''; if (ce && ce.tipo === 'n') valor = ce.nf === 'dddd\\ d' ? fechaLarga(isoDeSerial(ce.v)).split(' de ')[0] : (ce.nf && /yyyy/.test(ce.nf) ? fechaCorta(isoDeSerial(ce.v)) : String(valor).replace('.', ','));
        x.push('<td' + (z ? ' rowspan="' + (z[2] - z[0] + 1) + '" colspan="' + (z[3] - z[1] + 1) + '"' : '') + ' style="' + estilo + '">' + htmlEsc(valor) + '</td>');
      }
      x.push('</tr>');
    }
    x.push('</table>');
    m.imgs.forEach(function (im) {
      var left = 0, top = 0; for (var c = c1; c < im.c; c++) left += anchoPx(def, c); for (var r = r1; r < im.r; r++) top += Math.round(altoPt(def, r) * 1.333);
      var u = 'data:' + im.img.mime + ';base64,' + bytesAB64(im.img.bytes);
      x.push('<img src="' + u + '" alt="" style="position:absolute;left:' + (left + (im.off || 0)) + 'px;top:' + (top + 2) + 'px;width:' + im.w + 'px;height:' + im.h + 'px">');
    });
    x.push('</div>');
    if (m.extra.texto.length || m.extra.listas.length || (h.fotos && h.fotos.length) || (h.croquis && h.croquis.d)) {
      x.push('<div class="lo-anexo"><h2>Anexo del ' + htmlEsc(fechaLarga(h.fecha)) + '</h2>');
      m.extra.texto.forEach(function (t) { x.push('<h3>' + htmlEsc(t.id) + '</h3><div class="lo-texto">' + htmlEsc(t.texto) + '</div>'); });
      m.extra.listas.forEach(function (l) { x.push('<h3>' + htmlEsc(l.id) + '</h3><div class="lo-texto">' + l.items.map(function (i) { return htmlEsc(i.nombre + (i.num !== null ? ' — N.º ' + i.num : '')); }).join('<br>') + '</div>'); });
      if (h.croquis && h.croquis.d && partesDataUrl(h.croquis.d)) x.push('<h3>Croquis</h3><img class="lo-img-croquis" src="' + h.croquis.d + '" alt="">');
      (h.fotos || []).forEach(function (p) { if (p.d && partesDataUrl(p.d)) x.push('<img class="lo-img-foto" src="' + p.d + '" alt="">'); });
      x.push('</div>');
    }
    x.push('</section>'); return x.join('');
  }
  function isoDeSerial(n) { var d = new Date(Date.UTC(1899, 11, 30) + n * 86400000); return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()); }
  function registrarFormatoDef(def) {
    return registrarFormato({ id: def.id, nombre: def.nombre, def: def,
      xlsx: function (libro, fechas) { return construirXlsxDef(def, libro, fechas); },
      html: function (libro, fechas) { var hs = ordenarHojas(libro.hojas, fechas); return hs.length ? hs.map(function (hh) { return htmlHojaDef(def, libro, hh); }).join('') : '<section class="lo-pag"><p>No hay hojas para imprimir.</p></section>'; } });
  }

  // ------------------------------------------------------------------------------------------------ API
  var API = {
    version: VERSION_FORMATO,
    abrir: abrir,                         // PUNTO DE ENGANCHE: LibroObra.abrir(contenedor, datosDeLaObra, opciones) -> Promise<pantalla>
    nuevoLibro: nuevoLibro, hojaVacia: hojaVacia, sincronizarHoja: sincronizarHoja, mezclarListasPaquete: mezclarListasPaquete, agregarFila: agregarFila, quitarFila: quitarFila, renombrarFila: renombrarFila, filasConDato: filasConDato, normalizarDatosObra: normalizarDatosObra, hojaTieneContenido: hojaTieneContenido,
    leerEtrLibro: leerEtrLibro, serializar: serializar, nombreArchivo: nombreArchivo,
    construirXlsx: construirXlsx, htmlImpresion: htmlImpresion, documentoImprimible: documentoImprimible,
    almacenes: { memoria: almacenMemoria, localStorage: almacenLocalStorage, indexedDB: almacenIndexedDB, auto: crearAlmacen },
    reducirImagen: reducirImagen, entregarArchivo: entregarArchivo,
    formatos: function () { return Object.keys(FORMATOS).map(function (k) { return { id: k, nombre: FORMATOS[k].nombre }; }); }, registrarFormato: registrarFormato, _FORMATOS: FORMATOS,
    registrarFormatoDef: registrarFormatoDef, renderFormato: renderFormato, contenidoParaFormato: contenidoParaFormato,
    resumenClima: resumenClima, htmlResumenClima: htmlResumenClima, copiarDelAnterior: copiarDelAnterior, sincronizarRubros: sincronizarRubros, rubrosProgramados: rubrosProgramados,
    frases: { nuevo: frasesNuevo, limpiar: frasesLimpiar, ordenadas: frasesOrdenadas, usar: frasesUsar, agregar: frasesAgregar, quitar: frasesQuitar, aTexto: agregarFraseATexto },
    textoFranja: textoFranja, esLluvia: esLluvia, trabajoTexto: trabajoTexto, visitaTexto: visitaTexto, climaDe: climaDe,
    _interno: { crearZip: crearZip, leerZip: leerZip, crc32: crc32, utf8: utf8, deUtf8: deUtf8, esFechaISO: esFechaISO, fechaLarga: fechaLarga, imagenLista: imagenLista, Pad: Pad, b64ABytes: b64ABytes, bytesAB64: bytesAB64, CAMPOS_OBRA: CAMPOS_OBRA }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  global.LibroObra = API;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
