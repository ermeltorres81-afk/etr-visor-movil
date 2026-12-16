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
    ['ubicacion', 'Ubicación'], ['contrato', 'N.º de contrato'], ['plazo', 'Plazo'], ['equipo', 'Equipo técnico']
  ];
  var DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var CLIMAS = ['', 'Soleado', 'Nublado', 'Lluvia ligera', 'Lluvia fuerte', 'Viento'];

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
  function nuevoLibro(obra, autor) {
    var o = obra && obra.campos ? obra : normalizarDatosObra(obra);   // acepta los datos ya normalizados
    return {
      formato: 'etrlibro', version: VERSION_FORMATO, id: idAzar(), creado: ahoraISO(), actualizado: ahoraISO(),
      cod: o.cod, obra: o.campos, autor: { nombre: txt(autor && autor.nombre), frente: txt(autor && autor.frente) }, hojas: []
    };
  }
  function hojaVacia(fecha) {
    return {
      fecha: fecha, clima: '', personal: '', descripcion: '', observaciones: '', croquis: null, fotos: [],
      firmas: { contratista: null, fiscalizador: null }, actualizado: ahoraISO()
    };
  }
  // Acepta (a) la seccion «libroObra» del paquete .etrapu, (b) el proyecto completo del paquete (usa datos.*), (c) nada.
  function normalizarDatosObra(d) {
    d = d || {};
    var lo = d.libroObra || (d.obra !== undefined && typeof d.obra === 'string' ? d : null);
    var campos = {}, i;
    for (i = 0; i < CAMPOS_OBRA.length; i++) campos[CAMPOS_OBRA[i][0]] = '';
    var cod = txt(d.cod);
    if (lo) {
      for (i = 0; i < CAMPOS_OBRA.length; i++) campos[CAMPOS_OBRA[i][0]] = txt(lo[CAMPOS_OBRA[i][0]]);
      cod = txt(lo.cod || d.cod);
    } else if (d.datos) {
      campos.obra = txt(d.datos.proyecto || d.nombre); campos.entidad = txt(d.datos.institucion || d.cliente);
      campos.contratista = txt(d.datos.oferente); campos.ubicacion = txt(d.datos.ubicacion); campos.plazo = txt(d.datos.plazo);
    } else if (d.nombre) { campos.obra = txt(d.nombre); campos.entidad = txt(d.cliente); }
    return { cod: cod, campos: campos };
  }
  function hojaTieneContenido(h) {
    if (!h) return false;
    return !!(txt(h.descripcion).trim() || txt(h.observaciones).trim() || txt(h.personal).trim() || txt(h.clima).trim() ||
      (h.croquis && h.croquis.d) || (h.fotos && h.fotos.length) || (h.firmas && (h.firmas.contratista || h.firmas.fiscalizador)));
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
      obra: {}, autor: { nombre: txt(o.autor && o.autor.nombre), frente: txt(o.autor && o.autor.frente) }, hojas: []
    };
    for (var i = 0; i < CAMPOS_OBRA.length; i++) libro.obra[CAMPOS_OBRA[i][0]] = txt(o.obra && o.obra[CAMPOS_OBRA[i][0]]);
    var vistas = {};
    (Array.isArray(o.hojas) ? o.hojas : []).forEach(function (h) {
      if (!h || !esFechaISO(h.fecha)) { avisos.push('Se ignoró una hoja con fecha no válida.'); return; }
      var limpia = hojaVacia(h.fecha);
      limpia.clima = txt(h.clima); limpia.personal = txt(h.personal); limpia.descripcion = txt(h.descripcion); limpia.observaciones = txt(h.observaciones);
      limpia.actualizado = txt(h.actualizado);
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
    var pares = [['entidad', 'contratista'], ['fiscalizador', 'ubicacion'], ['contrato', 'plazo']], etiqueta = {};
    CAMPOS_OBRA.forEach(function (p) { etiqueta[p[0]] = p[1]; });
    pares.forEach(function (p) {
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
    L.celda(r, 0, 'Clima', E.etiqueta); L.caja(r, 1, r, 3, txt(h.clima), E.valor);
    L.celda(r, 4, 'Personal en obra', E.etiqueta); L.caja(r, 5, r, 7, txt(h.personal), E.valor); L.alto(r, Math.max(20, lineasDe(h.personal, 38) * 15 + 4)); r++;
    return r;
  }
  function filaImagen(L, r, rec, anchoMax, altoMax, col, nombre) {   // pone la imagen y devuelve cuantas filas ocupa
    var im = imagenLista(rec); if (!im) return 0;
    var t = ajustar(im.w, im.h, anchoMax, altoMax);
    L.imagen(r, col, 4, t.w, t.h, im, nombre);
    return Math.ceil(t.h / PX_FILA) + 1;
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
    r = seccion(L, r, 'OBSERVACIONES Y ÓRDENES'); r = bloqueTexto(L, r, h.observaciones, 6);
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
      x.push('<xdr:oneCellAnchor><xdr:from><xdr:col>' + im.c + '</xdr:col><xdr:colOff>' + (im.offX * 9525) + '</xdr:colOff><xdr:row>' + (im.r - 1) + '</xdr:row><xdr:rowOff>' + (4 * 9525) + '</xdr:rowOff></xdr:from>' +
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
    var hojas = ordenarHojas(libro.hojas, opciones && opciones.fechas);
    if (!hojas.length) { var vacia = hojaVacia(''); vacia.fecha = ''; hojas = [vacia]; }
    var tabla = new TablaTextos(), archivos = [], usados = {}, nombres = [], medias = {}, nMedia = 0;
    var tiposImg = {}, sobrescribe = [];
    hojas.forEach(function (h, i) {
      var L = disenarHojaDia(libro, h, i), n = i + 1, conDibujo = L.imgs.length > 0;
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
    x.push('<tr><th>Equipo técnico</th><td colspan="3">' + htmlEsc(o.equipo) + '</td></tr>');
    x.push(fila('Fecha', fechaLarga(h.fecha), 'Registrado por', [txt(libro.autor && libro.autor.nombre), txt(libro.autor && libro.autor.frente)].filter(Boolean).join(' - ')));
    x.push(fila('Clima', h.clima, 'Personal en obra', h.personal));
    x.push('</table><h2>Descripción de lo ejecutado</h2><div class="lo-texto">' + htmlEsc(h.descripcion) + '</div>');
    x.push('<h2>Observaciones y órdenes</h2><div class="lo-texto">' + htmlEsc(h.observaciones) + '</div>');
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
  function documentoImprimible(libro, fechas, css) {
    return '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Libro de obra</title><style>' + (css || '') + '</style></head><body class="lo-doc">' + htmlImpresion(libro, fechas) + '</body></html>';
  }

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
  function imprimirHojas(libro, fechas, opciones) {
    if (opciones && opciones.imprimir) return Promise.resolve(opciones.imprimir(documentoImprimible(libro, fechas, CSS_IMPRESION_MINIMO)));
    if (global.EtrArchivos && typeof global.EtrArchivos.imprimirHtml === 'function') {
      try { global.EtrArchivos.imprimirHtml(documentoImprimible(libro, fechas, CSS_IMPRESION_MINIMO), 'Libro de obra'); return Promise.resolve('puente'); } catch (e) { /* sigue */ }
    }
    var raiz = h('div', { class: 'lo-print-root' }); raiz.innerHTML = htmlImpresion(libro, fechas);
    document.body.appendChild(raiz); document.body.classList.add('lo-imprimiendo');
    function limpiar() { document.body.classList.remove('lo-imprimiendo'); if (raiz.parentNode) raiz.parentNode.removeChild(raiz); global.removeEventListener('afterprint', limpiar); }
    global.addEventListener('afterprint', limpiar);
    try { global.print(); } finally { setTimeout(limpiar, 60000); }
    return Promise.resolve('imprimir');
  }
  var CSS_IMPRESION_MINIMO = 'body{font:12px Arial,sans-serif}.lo-pag{page-break-after:always}h1{text-align:center;font-size:18px}h2{font-size:13px;background:#2B6E5C;color:#fff;padding:3px 6px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #777;padding:3px 6px;text-align:left}th{background:#e8eeea;width:18%}.lo-texto{border:1px solid #777;min-height:90px;padding:6px;white-space:pre-wrap}.lo-croquis{border:1px solid #777;min-height:220px;text-align:center}.lo-img-croquis{max-width:100%;max-height:420px}.lo-img-foto{max-width:48%;max-height:260px;margin:2px}.lo-firmas{display:flex;gap:24px;margin-top:20px}.lo-firma{flex:1;text-align:center}.lo-img-firma{max-height:90px;max-width:100%}.lo-linea{border-top:1px solid #000;margin-top:70px;padding-top:3px;font-weight:bold}';

  // ---- La pantalla del libro
  function abrir(contenedor, datosObra, opciones) {
    opciones = opciones || {};
    var almacen = opciones.almacen || crearAlmacen(), obra = normalizarDatosObra(datosObra), clave = 'libro::' + (obra.cod || 'sin-codigo');
    var avisoAlmacen = '';
    return almacen.leer(clave).then(null, function () {
      // el almacen escogido solo no sirve (p. ej. IndexedDB bloqueada): se prueba con localStorage y, si tampoco, con memoria (con aviso claro)
      if (opciones.almacen) throw new Error('No se pudo abrir el almacenamiento del celular.');
      almacen = almacenLocalStorage(); avisoAlmacen = 'El almacenamiento principal del celular no respondi\u00f3; se guarda en el secundario.';
      return almacen.leer(clave).then(null, function () { almacen = almacenMemoria(); avisoAlmacen = 'ATENCI\u00d3N: este celular no deja guardar. Saca una copia (.etrlibro) antes de cerrar la app.'; return null; });
    }).then(function (guardado) {
      var libro, avisosCarga = avisoAlmacen ? [avisoAlmacen] : [];
      if (guardado) {
        try { var lec = leerEtrLibro(guardado); libro = lec.libro; avisosCarga = avisosCarga.concat(lec.avisos); }
        catch (e) { avisosCarga.push('El libro guardado no se pudo leer; se empezó uno nuevo (el dañado queda en el respaldo).'); almacen.guardar(clave + '::danado', guardado); libro = nuevoLibro(obra, opciones.autor); }
        // lo que el programa manda NO pisa lo que el ingeniero ya cambio: solo rellena lo que esta vacio
        CAMPOS_OBRA.forEach(function (c) { if (!txt(libro.obra[c[0]]).trim() && obra.campos[c[0]]) libro.obra[c[0]] = obra.campos[c[0]]; });
        if (!libro.cod) libro.cod = obra.cod;
        if (opciones.autor) { if (!libro.autor.nombre) libro.autor.nombre = txt(opciones.autor.nombre); if (!libro.autor.frente) libro.autor.frente = txt(opciones.autor.frente); }
      } else libro = nuevoLibro(obra, opciones.autor);
      return new PantallaLibro(contenedor, libro, almacen, clave, opciones, avisosCarga);
    });
  }

  function PantallaLibro(contenedor, libro, almacen, clave, opciones, avisos) {
    var self = this;
    this.libro = libro; this.almacen = almacen; this.clave = clave; this.opciones = opciones; this.cont = contenedor;
    this.fecha = esFechaISO(opciones.fecha) ? opciones.fecha : hoyISO(); this.temporizador = null; this.pendiente = false; this.pads = {};
    this.mensajeTxt = avisos && avisos.length ? avisos.join(' ') : '';
    this.estadoGuardado = 'listo'; this.ultimoGuardado = Promise.resolve();
    contenedor.classList.add('lo-raiz'); contenedor.innerHTML = '';
    this.alSalir = function () { self.guardarYa(); };
    if (global.addEventListener) { global.addEventListener('pagehide', this.alSalir); }
    if (global.document) document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') self.guardarYa(); });
    this.armar();
  }
  PantallaLibro.prototype.programarGuardado = function () {
    var self = this; this.pendiente = true; this.pintarEstado('guardando…');
    clearTimeout(this.temporizador); this.temporizador = setTimeout(function () { self.guardarYa(); }, 500);
  };
  PantallaLibro.prototype.guardarYa = function () {
    var self = this; clearTimeout(this.temporizador);
    if (!this.pendiente) return this.ultimoGuardado;
    this.pendiente = false; this.libro.actualizado = ahoraISO();
    this.ultimoGuardado = this.almacen.guardar(this.clave, serializar(this.libro)).then(function () { self.pintarEstado('guardado en el celular'); },
      function (e) { self.pintarEstado('NO se pudo guardar: ' + (e && e.message ? e.message : e)); });
    return this.ultimoGuardado;
  };
  PantallaLibro.prototype.pintarEstado = function (t) { this.estadoGuardado = t; if (this.elEstado) this.elEstado.textContent = t; };
  PantallaLibro.prototype.mensaje = function (t, malo) { this.mensajeTxt = t; if (this.elMsg) { this.elMsg.textContent = t; this.elMsg.className = 'lo-msg' + (malo ? ' lo-malo' : '') + (t ? '' : ' lo-oculto'); } };
  PantallaLibro.prototype.hojaActual = function () { return buscarHoja(this.libro, this.fecha); };
  PantallaLibro.prototype.tocar = function () { var hh = this.hojaActual(); if (hh) hh.actualizado = ahoraISO(); this.programarGuardado(); };

  PantallaLibro.prototype.armar = function () {
    var self = this, libro = this.libro;
    this.cont.innerHTML = '';
    var cab = h('div', { class: 'lo-cabecera' }, [h('div', { class: 'lo-titulo', text: 'Libro de obra' }), h('div', { class: 'lo-obra', text: libro.obra.obra || libro.cod || '' })]);
    this.elEstado = h('div', { class: 'lo-estado', text: this.estadoGuardado });
    this.elMsg = h('div', { class: 'lo-msg lo-oculto' });
    this.cont.appendChild(cab); this.cont.appendChild(this.elEstado); this.cont.appendChild(this.elMsg);
    this.cont.appendChild(this.panelDatos());
    this.cont.appendChild(this.panelFechas());
    this.zonaHoja = h('div', { class: 'lo-zona-hoja' }); this.cont.appendChild(this.zonaHoja);
    this.cont.appendChild(this.panelExportar());
    this.pintarHoja(); this.mensaje(this.mensajeTxt);
  };
  PantallaLibro.prototype.campoTexto = function (rotulo, valor, alCambiar, opc) {
    opc = opc || {};
    var el = opc.largo ? h('textarea', { rows: opc.filas || 3, class: 'lo-entrada' }) : h('input', { type: 'text', class: 'lo-entrada' });
    el.value = valor || '';
    el.addEventListener('input', function () { alCambiar(el.value); });
    return h('label', { class: 'lo-campo' }, [h('span', { class: 'lo-rotulo', text: rotulo }), el]);
  };
  PantallaLibro.prototype.panelDatos = function () {
    var self = this, libro = this.libro, det = h('details', { class: 'lo-panel' });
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
  PantallaLibro.prototype.panelFechas = function () {
    var self = this, caja = h('div', { class: 'lo-panel lo-fechas' });
    var entrada = h('input', { type: 'date', class: 'lo-entrada lo-fecha', value: this.fecha });
    entrada.addEventListener('change', function () { if (esFechaISO(entrada.value)) { self.escogerFecha(entrada.value); } });
    this.elFecha = entrada; this.elChips = h('div', { class: 'lo-chips' });
    caja.appendChild(h('div', { class: 'lo-fila' }, [h('span', { class: 'lo-rotulo', text: 'Día:' }), entrada, h('button', { type: 'button', class: 'lo-boton', text: 'Hoy', onclick: function () { self.escogerFecha(hoyISO()); } })]));
    caja.appendChild(this.elChips); this.pintarChips();
    return caja;
  };
  PantallaLibro.prototype.pintarChips = function () {
    var self = this, hojas = ordenarHojas(this.libro.hojas); this.elChips.innerHTML = '';
    if (!hojas.length) { this.elChips.appendChild(h('span', { class: 'lo-nota', text: 'Todavía no hay hojas. Escoge un día y toca «Crear hoja».' })); return; }
    hojas.forEach(function (hh) {
      this.elChips.appendChild(h('button', { type: 'button', class: 'lo-chip' + (hh.fecha === self.fecha ? ' lo-activo' : ''), text: fechaCorta(hh.fecha), onclick: function () { self.escogerFecha(hh.fecha); } }));
    }, this);
  };
  PantallaLibro.prototype.escogerFecha = function (f) {
    this.guardarPads(); this.fecha = f; this.elFecha.value = f; this.pintarChips(); this.pintarHoja();
  };
  PantallaLibro.prototype.guardarPads = function () {
    var hh = this.hojaActual(); if (!hh || !this.pads.croquis) return;
    hh.croquis = this.pads.croquis.exportar();
    ['contratista', 'fiscalizador'].forEach(function (k) { var p = this.pads[k]; if (p) { var e = p.exportar(); hh.firmas[k] = e ? { d: e.d, w: e.w, h: e.h } : null; } }, this);
  };
  PantallaLibro.prototype.pintarHoja = function () {
    var self = this, hh = this.hojaActual(), z = this.zonaHoja; z.innerHTML = ''; this.pads = {};
    if (!hh) {
      z.appendChild(h('div', { class: 'lo-panel lo-vacia' }, [
        h('p', { text: 'No hay hoja del ' + fechaLarga(this.fecha) + '. Si ese día no se trabajó, no hace falta crearla.' }),
        h('button', { type: 'button', class: 'lo-boton lo-primario', text: 'Crear hoja de este día', onclick: function () {
          var nueva = hojaVacia(self.fecha); self.libro.hojas.push(nueva); self.tocar(); self.pintarChips(); self.pintarHoja(); } })]));
      return;
    }
    z.appendChild(h('h3', { class: 'lo-fecha-larga', text: fechaLarga(hh.fecha) }));
    var sel = h('select', { class: 'lo-entrada' }); CLIMAS.forEach(function (c) { var o = h('option', { value: c, text: c || '(clima)' }); if (c === hh.clima) o.selected = true; sel.appendChild(o); });
    sel.addEventListener('change', function () { hh.clima = sel.value; self.tocar(); });
    z.appendChild(h('div', { class: 'lo-panel' }, [
      h('label', { class: 'lo-campo' }, [h('span', { class: 'lo-rotulo', text: 'Clima' }), sel]),
      this.campoTexto('Personal en obra', hh.personal, function (v) { hh.personal = v; self.tocar(); }, { largo: true, filas: 2 }),
      this.campoTexto('Descripción de lo ejecutado', hh.descripcion, function (v) { hh.descripcion = v; self.tocar(); }, { largo: true, filas: 6 }),
      this.campoTexto('Observaciones y órdenes', hh.observaciones, function (v) { hh.observaciones = v; self.tocar(); }, { largo: true, filas: 6 })]));
    z.appendChild(this.panelCroquis(hh)); z.appendChild(this.panelFotos(hh)); z.appendChild(this.panelFirmas(hh));
    var seguro = false, btn = h('button', { type: 'button', class: 'lo-boton lo-peligro', text: 'Borrar esta hoja' });
    btn.addEventListener('click', function () {
      if (!seguro) { seguro = true; btn.textContent = '¿Seguro? Toca otra vez para borrar'; setTimeout(function () { seguro = false; btn.textContent = 'Borrar esta hoja'; }, 4000); return; }
      self.libro.hojas = self.libro.hojas.filter(function (x) { return x !== hh; }); self.pads = {}; self.tocar(); self.pintarChips(); self.pintarHoja(); self.mensaje('Hoja borrada.');
    });
    z.appendChild(h('div', { class: 'lo-panel' }, [btn]));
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
  PantallaLibro.prototype.panelExportar = function () {
    var self = this, libro = this.libro, caja = h('div', { class: 'lo-panel' });
    caja.appendChild(h('div', { class: 'lo-rotulo', text: 'Sacar el libro' }));
    function accion(texto, fn) {
      return h('button', { type: 'button', class: 'lo-boton', text: texto, onclick: function () {
        self.guardarPads(); self.guardarYa().then(function () { return fn(); }).then(function (como) { if (como === 'cancelado') self.mensaje('Cancelado.'); else self.mensaje('Listo (' + texto + ').'); },
          function (e) { self.mensaje('No se pudo: ' + (e && e.message ? e.message : e), true); });
      } });
    }
    var uno = function () { return self.hojaActual() ? [self.fecha] : []; };
    caja.appendChild(accion('Excel de todo el libro (.xlsx)', function () { return entregarArchivo(nombreArchivo(libro, 'xlsx'), construirXlsx(libro), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', self.opciones); }));
    caja.appendChild(accion('Excel solo de este día', function () {
      if (!uno().length) return Promise.reject(new Error('Este día no tiene hoja.'));
      return entregarArchivo(nombreArchivo(libro, 'xlsx', self.fecha), construirXlsx(libro, { fechas: uno() }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', self.opciones); }));
    caja.appendChild(accion('Imprimir / PDF de este día', function () { if (!uno().length) return Promise.reject(new Error('Este día no tiene hoja.')); return imprimirHojas(libro, uno(), self.opciones); }));
    caja.appendChild(accion('Imprimir / PDF de todo el libro', function () { return imprimirHojas(libro, null, self.opciones); }));
    caja.appendChild(accion('Copia para la oficina (.etrlibro)', function () { return entregarArchivo(nombreArchivo(libro, 'etrlibro'), serializar(libro), 'application/json', self.opciones); }));
    caja.appendChild(h('p', { class: 'lo-nota', text: 'La copia .etrlibro es la que se manda a la oficina: el programa junta los libros de varios celulares por fecha.' }));
    return caja;
  };
  PantallaLibro.prototype.exportarXlsx = function (fechas) { return construirXlsx(this.libro, fechas ? { fechas: fechas } : null); };
  PantallaLibro.prototype.exportarEtrLibro = function () { this.guardarPads(); return serializar(this.libro); };
  PantallaLibro.prototype.cerrar = function () {
    this.guardarPads(); this.pendiente = true; var p = this.guardarYa();
    if (global.removeEventListener) global.removeEventListener('pagehide', this.alSalir);
    this.cont.innerHTML = ''; return p;
  };

  // ------------------------------------------------------------------------------------------------ API
  var API = {
    version: VERSION_FORMATO,
    abrir: abrir,                         // PUNTO DE ENGANCHE: LibroObra.abrir(contenedor, datosDeLaObra, opciones) -> Promise<pantalla>
    nuevoLibro: nuevoLibro, hojaVacia: hojaVacia, normalizarDatosObra: normalizarDatosObra, hojaTieneContenido: hojaTieneContenido,
    leerEtrLibro: leerEtrLibro, serializar: serializar, nombreArchivo: nombreArchivo,
    construirXlsx: construirXlsx, htmlImpresion: htmlImpresion, documentoImprimible: documentoImprimible,
    almacenes: { memoria: almacenMemoria, localStorage: almacenLocalStorage, indexedDB: almacenIndexedDB, auto: crearAlmacen },
    reducirImagen: reducirImagen, entregarArchivo: entregarArchivo,
    _interno: { crearZip: crearZip, leerZip: leerZip, crc32: crc32, utf8: utf8, deUtf8: deUtf8, esFechaISO: esFechaISO, fechaLarga: fechaLarga, imagenLista: imagenLista, Pad: Pad, b64ABytes: b64ABytes, bytesAB64: bytesAB64, CAMPOS_OBRA: CAMPOS_OBRA }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  global.LibroObra = API;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
