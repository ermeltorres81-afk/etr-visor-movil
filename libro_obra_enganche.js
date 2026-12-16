// Conecta el módulo del libro de obra (libro_obra.js) con el visor: pestaña «Libro de obra» dentro de cada obra.
(function(){
  if(typeof ETRVisor === 'undefined' || typeof LibroObra === 'undefined') return;
  ETRVisor.registrarModulo({ id:'libro', titulo:'Libro de obra', render:function(cont, ctx){
    LibroObra.abrir(cont, (ctx.proyecto && (ctx.proyecto.libroObra || ctx.proyecto)), { autor:{ nombre:'', frente:'' } });
  }});
})();
