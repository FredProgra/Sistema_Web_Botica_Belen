import { db } from "../config/firebase-config.js?v=2.4.1";
import { AuthService } from "../services/AuthService.js?v=2.4.1";
import { ProductoService } from "../services/ProductoService.js?v=2.4.1";
import { ClienteService } from "../services/ClienteService.js?v=2.4.1";
import { ProveedorService } from "../services/ProveedorService.js?v=2.4.1";
import { UsuarioService } from "../services/UsuarioService.js?v=2.4.1";
import { VentasService } from "../services/VentasService.js?v=2.4.1";
import { collection, doc, getDocs, limit, orderBy, query, serverTimestamp, updateDoc } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const $ = id => document.getElementById(id);
const servicios = { auth:new AuthService(), productos:new ProductoService(), clientes:new ClienteService(), proveedores:new ProveedorService(), usuarios:new UsuarioService(), ventas:new VentasService() };
let ventaPendiente=null, stockOriginalEdicion=null, graficoVentasVendedor=null;
function clavePendiente(){return `botica_venta_pendiente_${sesion?.id}`;}
function persistirPendiente(){try{if(ventaPendiente)sessionStorage.setItem(clavePendiente(),JSON.stringify(ventaPendiente));else sessionStorage.removeItem(clavePendiente());}catch{}}
function recuperarPendiente(){ventaPendiente=null;try{const v=JSON.parse(sessionStorage.getItem(clavePendiente())||"null");if(v?.clave&&v?.huella)ventaPendiente=v;}catch{}}
let sesion=null, productos=[], clientes=[], proveedores=[], usuarios=[], ventas=[], ventasFiltradas=[], paginaVentas=1, alertas=[], carrito=[], graficoCategorias=null;
const pilaFoco=[];
let ventasReporte=[], paginaReporte=1;
const tamanoPaginaVentas=5, tamanoPaginaReporte=10;
const escapar = valor => String(valor ?? "").replace(/[&<>'"]/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]));
const dinero = n => `S/ ${Number(n||0).toFixed(2)}`;
const fecha = v => { const d=typeof v?.toDate==="function"?v.toDate():new Date(v||0); return Number.isNaN(d.getTime())?"Sin fecha":d.toLocaleDateString("es-PE",{timeZone:"America/Lima",day:"2-digit",month:"2-digit",year:"numeric"}); };
const fechaDia = v => {const d=typeof v?.toDate==="function"?v.toDate():new Date(v||0);if(Number.isNaN(d.getTime()))return "";const parts=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"America/Lima",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(d).map(x=>[x.type,x.value]));return `${parts.year}-${parts.month}-${parts.day}`;};
// El número comercial se conserva tal como quedó registrado en la venta.
// No se recalcula según el orden de la lista, para que no cambie con el tiempo.
const codigoVentaVisible = v => v?.codigo || "Sin número";
const esAdmin = () => sesion?.rol==="Administrador";
const normalizar = valor => String(valor ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es").replace(/\s+/g," ").trim();
const conteo = (cantidad, singular, plural) => `${cantidad} ${cantidad===1?singular:plural}`;
const actualizarContador = (id, visibles, totales, singular, plural) => {const el=$(id);if(el)el.textContent=totales>visibles?`${visibles} de ${conteo(totales,singular,plural)}`:conteo(visibles,singular,plural);};
const estadoHtml = valor => `<span class="status-badge ${valor==='Activo'||valor==='Confirmada'||valor==='Resuelta'?'active':'inactive'}">${escapar(valor)}</span>`;

function notificar(texto,tipo="success") { const aviso=$("mensaje-sistema")||Object.assign(document.createElement("div"),{id:"mensaje-sistema"}); aviso.className=`alert alert-${tipo} position-fixed top-0 end-0 m-3 shadow`; aviso.setAttribute("role",tipo==="danger"?"alert":"status"); aviso.textContent=texto; if(!aviso.parentNode)document.body.appendChild(aviso); setTimeout(()=>aviso.remove(),4500); }
function errorFormulario(id,error){$(id).textContent=error.message||"No se pudo completar la operación.";}
function abrirModal(id){const m=$(id);if(!m||m.classList.contains("show"))return;pilaFoco.push(document.activeElement);m.classList.add("show");m.setAttribute("aria-hidden","false");document.body.classList.add("modal-open");m.querySelector("input:not([type=hidden]),select,button")?.focus();}
function cerrarModal(id){const m=$(id);if(!m||!m.classList.contains("show"))return;m.classList.remove("show");m.setAttribute("aria-hidden","true");if(document.querySelector(".modal.show"))document.body.classList.add("modal-open");else document.body.classList.remove("modal-open");const anterior=pilaFoco.pop();(anterior&&document.contains(anterior)?anterior:document.activeElement)?.focus?.();}
function focusTrap(e){const m=e.currentTarget;if(e.key!=="Tab"||!m.classList.contains("show"))return;const f=[...m.querySelectorAll('button,input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter(x=>!x.disabled&&x.getClientRects().length>0&&x.type!=="hidden");if(!f.length)return;const a=f[0],z=f.at(-1);if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus();}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus();}}

function aplicarPermisos(){document.querySelectorAll(".summary-card.red-card,.summary-card.green-card,[data-admin-only]").forEach(x=>x.hidden=!esAdmin());document.querySelectorAll('[data-section="usuarios"],[data-section="proveedores"]').forEach(x=>x.hidden=!esAdmin()); document.querySelectorAll('#inventario .primary-button,#tablaProductos .action-button').forEach(x=>x.hidden=!esAdmin()); if($("campoReporteVendedor"))$("campoReporteVendedor").hidden=!esAdmin(); $("nombreUsuarioActivo").textContent=`${sesion.nombre} · ${sesion.rol}`;$("saludoNombre").textContent=sesion.nombre;}
function mostrarSeccion(nombre){if(!sesion)return; if(!["inicio","ventas","inventario","clientes","proveedores","usuarios","reportes","alertas"].includes(nombre))nombre="inicio"; if(!esAdmin()&&["usuarios","proveedores"].includes(nombre)){notificar("No tiene permisos para abrir este módulo.","warning");nombre="inicio";} document.querySelectorAll(".section").forEach(s=>s.classList.toggle("hidden",s.id!==nombre));document.querySelectorAll(".menu-item").forEach(b=>{const a=b.dataset.section===nombre;b.classList.toggle("active",a);b.setAttribute("aria-current",a?"page":"false");});history.replaceState(null,"",`${location.pathname}?seccion=${nombre}`);if(nombre==="ventas")cargarVentas().catch(err=>notificar(err.message,"danger"));if(nombre==="reportes")Promise.all([cargarProductos(),cargarVentas()]).then(cargarReporte).catch(err=>notificar(err.message,"danger"));if(nombre==="alertas")cargarAlertas().catch(err=>notificar(err.message,"danger"));$(nombre)?.querySelector("h1")?.focus?.();}

async function cargarProductos(){productos=await servicios.productos.listar();renderProductos(productos);actualizarSelects();actualizarResumen();}
const fechaVisible = valor => /^\d{4}-\d{2}-\d{2}$/.test(String(valor||"")) ? String(valor).split("-").reverse().join("/") : "";
function diasHastaVencer(valor){const f=String(valor||"");if(!/^\d{4}-\d{2}-\d{2}$/.test(f))return null;return Math.round((Date.parse(f+"T00:00:00Z")-Date.parse(fechaDia(new Date())+"T00:00:00Z"))/86400000);}
function vencimientoInfo(p){const dias=diasHastaVencer(p?.fechaVencimiento),fecha=fechaVisible(p?.fechaVencimiento);if(dias===null)return{txt:"—",clase:""};if(dias<0)return{txt:`${fecha} · Vencido`,clase:"expiry-bad"};if(dias<=30)return{txt:`${fecha} · ${conteo(dias,"día","días")}`,clase:"expiry-soon"};return{txt:fecha,clase:""};}
function renderProductos(lista){$("tablaProductos").innerHTML=lista.length?lista.map(p=>{const v=vencimientoInfo(p);return `<tr><td>${escapar(p.codigo)}</td><td><span class="product-name">${escapar(p.nombre)}</span>${p.lote?`<small class="product-sub">Lote ${escapar(p.lote)}</small>`:""}</td><td>${escapar(p.categoria)}</td><td>${Number(p.stock)}</td><td>${Number(p.stockMinimo||0)}</td><td>${dinero(p.precio)}</td><td><span class="${v.clase}">${escapar(v.txt)}</span></td><td>${estadoHtml(p.estado)}</td><td>${esAdmin()?`<button class="action-button edit-button" type="button" title="Editar" aria-label="Editar ${escapar(p.nombre)}" data-action="editarProducto" data-id="${escapar(p.id)}"><i class="bi bi-pencil-square" aria-hidden="true"></i></button>`:"Solo consulta"}</td></tr>`;}).join(""):'<tr><td colspan="9" class="empty-row">No hay productos registrados.</td></tr>';actualizarContador("estadoProductos",lista.length,productos.length,"producto","productos");}
function filtrarProductos(){const t=$("buscarProducto").value.toLowerCase(),c=$("categoriaFiltro").value,v=$("vencimientoFiltro").value;renderProductos(productos.filter(p=>{const dias=diasHastaVencer(p.fechaVencimiento);return (!t||`${p.codigo} ${p.nombre}`.toLowerCase().includes(t))&&(!c||p.categoria===c)&&(!v||(v==="vencidos"&&dias!==null&&dias<0)||(v==="proximos"&&dias!==null&&dias>=0&&dias<=30)||(v==="sin-dato"&&dias===null));}));}
function abrirModalProducto(id=""){if(!esAdmin())return notificar("Acceso restringido.","danger");const p=productos.find(x=>x.id===id);stockOriginalEdicion=p?.stock??null;$("formProducto").reset();$("productoId").value=id;$("tituloModalProducto").textContent=p?"Editar producto":"Nuevo producto";for(const campo of ["codigo","categoria","stock","stockMinimo","precioCompra","precio","lote","fechaVencimiento"]){$(campo).value=p?.[campo]??"";}$("nombreProducto").value=p?.nombre||"";$("estadoProducto").value=p?.estado||"Activo";$("errorProducto").textContent="";abrirModal("modalProducto");}
function ajustarCampoEntero(id,delta){const input=$(id);if(!input)return;const minimo=Number(input.min||0),actual=Number(input.value);input.value=String(Math.max(minimo,(Number.isInteger(actual)?actual:minimo)+delta));input.dispatchEvent(new Event("change",{bubbles:true}));}
async function guardarProducto(e){e.preventDefault();const b=e.submitter||e.currentTarget.querySelector('[type="submit"]');if(b.disabled)return;b.disabled=true;try{const id=$("productoId").value;await servicios.productos.guardar({codigo:$("codigo").value,nombre:$("nombreProducto").value,categoria:$("categoria").value,stock:$("stock").value,stockOriginal:stockOriginalEdicion,stockMinimo:$("stockMinimo").value,precioCompra:$("precioCompra").value,precio:$("precio").value,lote:$("lote").value,fechaVencimiento:$("fechaVencimiento").value,estado:$("estadoProducto").value},id||null);cerrarModal("modalProducto");notificar("Producto guardado correctamente.");try{await cargarProductos();}catch{notificar("Registro guardado. Actualice la página para consultar los datos.","warning");}}catch(err){errorFormulario("errorProducto",err);}finally{b.disabled=false;}}

async function cargarClientes(){clientes=await servicios.clientes.listar();renderClientes(clientes);actualizarSelects();}
function renderClientes(lista){$("tablaCliente").innerHTML=lista.length?lista.map(c=>`<tr><td>${escapar(c.dni)}</td><td>${escapar(c.nombre)}</td><td>${escapar(c.apellido)}</td><td>${escapar(c.telefono)}</td><td>${escapar(c.direccion)}</td><td>${estadoHtml(c.estado)}</td><td><button class="action-button edit-button" type="button" title="Editar" aria-label="Editar cliente ${escapar(c.nombre)}" data-action="editarCliente" data-id="${escapar(c.id)}"><i class="bi bi-pencil-square" aria-hidden="true"></i></button></td></tr>`).join(""):'<tr><td colspan="7" class="empty-row">No hay clientes registrados.</td></tr>';actualizarContador("estadoClientes",lista.length,clientes.length,"cliente","clientes");}
function filtrarClientes(){const t=$("buscarCliente").value.toLowerCase();renderClientes(clientes.filter(c=>`${c.dni} ${c.nombre} ${c.apellido}`.toLowerCase().includes(t)));}
function abrirModalCliente(id=""){const c=clientes.find(x=>x.id===id);$("formCliente").reset();$("clienteId").value=id;$("tituloModalCliente").textContent=c?"Editar cliente":"Nuevo cliente";for(const campo of ["dni","nombre","apellido","telefono","direccion"]){const ids={dni:"dnicliente",nombre:"nombreCliente",apellido:"apellidoCliente",telefono:"telefonoCliente",direccion:"direccionCliente"};$(ids[campo]).value=c?.[campo]||"";}$("clienteEstado").value=c?.estado||"Activo";$("errorCliente").textContent="";abrirModal("modalCliente");}
async function guardarCliente(e){e.preventDefault();const b=e.submitter||e.currentTarget.querySelector('[type="submit"]');if(b.disabled)return;b.disabled=true;try{const id=$("clienteId").value;await servicios.clientes.guardar({dni:$("dnicliente").value,nombre:$("nombreCliente").value.trim(),apellido:$("apellidoCliente").value.trim(),telefono:$("telefonoCliente").value.trim(),direccion:$("direccionCliente").value.trim(),estado:$("clienteEstado").value},id||null);cerrarModal("modalCliente");notificar("Cliente guardado.");try{await cargarClientes();}catch{notificar("Registro guardado. Actualice la página para consultar los datos.","warning");}}catch(err){errorFormulario("errorCliente",err);}finally{b.disabled=false;}}

async function cargarProveedores(){if(!esAdmin())return;proveedores=await servicios.proveedores.listar();renderProveedores(proveedores);actualizarResumen();}
function renderProveedores(lista){$("tablaProveedor").innerHTML=lista.length?lista.map(p=>`<tr><td>${escapar(p.ruc)}</td><td>${escapar(p.razonSocial||p.nombre)}</td><td>${escapar(p.telefono)}</td><td>${escapar(p.direccion)}</td><td>${estadoHtml((p.estado||"").toLowerCase()==="activo"?"Activo":"Inactivo")}</td><td><button class="action-button edit-button" type="button" title="Editar" aria-label="Editar proveedor" data-action="editarProveedor" data-id="${escapar(p.id)}"><i class="bi bi-pencil-square" aria-hidden="true"></i></button></td></tr>`).join(""):'<tr><td colspan="6" class="empty-row">No hay proveedores registrados.</td></tr>';actualizarContador("estadoProveedores",lista.length,proveedores.length,"proveedor","proveedores");}
function filtrarProveedores(){const t=$("buscarProveedor").value.toLowerCase();renderProveedores(proveedores.filter(p=>`${p.ruc} ${p.razonSocial||p.nombre}`.toLowerCase().includes(t)));}
function abrirModalProveedor(id=""){if(!esAdmin())return;const p=proveedores.find(x=>x.id===id);$("formProveedor").reset();$("proveedorId").value=id;$("tituloModalProveedor").textContent=p?"Editar proveedor":"Nuevo proveedor";$("ruc").value=p?.ruc||"";$("nombreProveedor").value=p?.razonSocial||p?.nombre||"";$("telefonoProveedor").value=p?.telefono||"";$("correoProveedor").value=p?.correo||"";$("direccionProveedor").value=p?.direccion||"";$("estadoProveedor").value=(p?.estado||"Activo").replace(/^./,x=>x.toUpperCase());$("errorProveedor").textContent="";abrirModal("modalProveedor");}
async function guardarProveedor(e){e.preventDefault();const b=e.submitter||e.currentTarget.querySelector('[type="submit"]');if(b.disabled)return;b.disabled=true;try{const id=$("proveedorId").value;await servicios.proveedores.guardar({ruc:$("ruc").value,nombre:$("nombreProveedor").value,telefono:$("telefonoProveedor").value,correo:$("correoProveedor").value,direccion:$("direccionProveedor").value,estado:$("estadoProveedor").value},id||null);cerrarModal("modalProveedor");notificar("Proveedor guardado.");try{await cargarProveedores();}catch{notificar("Registro guardado. Actualice la página para consultar los datos.","warning");}}catch(err){errorFormulario("errorProveedor",err);}finally{b.disabled=false;}}

async function cargarUsuarios(){if(!esAdmin())return;usuarios=await servicios.usuarios.listar();renderUsuarios(usuarios);actualizarResumen();}
function renderUsuarios(lista){$("tablaUsuarios").innerHTML=lista.length?lista.map(u=>`<tr><td>${escapar(u.nombre)}</td><td>${escapar(u.username)}</td><td>${escapar(u.correo)}</td><td>${escapar(u.rol)}</td><td>${estadoHtml(u.estado)}</td><td><button class="action-button edit-button" type="button" title="Editar" aria-label="Editar usuario ${escapar(u.nombre)}" data-action="editarUsuario" data-id="${escapar(u.id)}"><i class="bi bi-pencil-square" aria-hidden="true"></i></button></td></tr>`).join(""):'<tr><td colspan="6" class="empty-row">No hay usuarios registrados.</td></tr>';actualizarContador("estadoUsuarios",lista.length,usuarios.length,"usuario","usuarios");}
function filtrarUsuarios(){const t=$("buscarUsuario").value.toLowerCase();renderUsuarios(usuarios.filter(u=>`${u.nombre} ${u.username} ${u.rol}`.toLowerCase().includes(t)));}
function abrirModalUsuario(id=""){if(!esAdmin())return;const u=usuarios.find(x=>x.id===id);$("formUsuario").reset();$("usuarioId").value=id;$("tituloModalUsuario").textContent=u?"Editar usuario":"Nuevo usuario";$("nombreUsuario").value=u?.nombre||"";$("username").value=u?.username||"";$("correoUsuario").value=u?.correo||"";$("correoUsuario").readOnly=Boolean(u);$("correoUsuario").title=u?"El correo de acceso se administra desde Firebase Authentication.":"";$("rol").value=u?.rol||"";$("estadoUsuario").value=u?.estado||"Activo";$("campoPasswordUsuario").hidden=Boolean(u);$("passwordUsuario").required=!u;$("errorUsuario").textContent="";abrirModal("modalUsuario");}
async function guardarUsuario(e){e.preventDefault();const b=e.submitter||e.currentTarget.querySelector('[type="submit"]');if(b.disabled)return;b.disabled=true;try{await servicios.usuarios.guardar({nombre:$("nombreUsuario").value,username:$("username").value,correo:$("correoUsuario").value,rol:$("rol").value,estado:$("estadoUsuario").value,password:$("passwordUsuario").value},$("usuarioId").value||null);cerrarModal("modalUsuario");notificar("Cuenta y perfil guardados.");try{await cargarUsuarios();}catch{notificar("Registro guardado. Actualice la página para consultar los datos.","warning");}}catch(err){errorFormulario("errorUsuario",err);}finally{b.disabled=false;}}

function actualizarSelects(){$("ventaProductoSelect").innerHTML='<option value="">Seleccione un producto</option>'+productos.filter(p=>p.estado==="Activo"&&Number(p.stock)>0).map(p=>`<option value="${escapar(p.id)}">${escapar(p.nombre)} · stock ${p.stock} · ${dinero(p.precio)}</option>`).join("");$("ventaClienteSelect").innerHTML='<option value="">Público general</option>'+clientes.filter(c=>c.estado==="Activo").map(c=>`<option value="${escapar(c.id)}">${escapar(c.nombre)} ${escapar(c.apellido)}</option>`).join("");}
function bloquearEdicionVenta(bloqueada){["ventaProductoSelect","ventaCantidad","ventaMetodo","ventaClienteSelect","agregarProductoVenta"].forEach(id=>$(id).disabled=bloqueada);$("carritoVenta").querySelectorAll("input,button").forEach(el=>el.disabled=bloqueada);}
function abrirModalVenta(){if(ventaPendiente){const d=JSON.parse(ventaPendiente.huella);$("formVentaRapida").reset();actualizarSelects();carrito=d.items.map(x=>{const p=productos.find(p=>p.id===x.productoId);return {...x,nombre:p?.nombre||x.productoId,precio:Number(p?.precio||0)};});$("ventaClienteSelect").value=d.clienteId||"";$("ventaMetodo").value=d.metodoPago;renderCarrito();bloquearEdicionVenta(true);notificar("Hay una venta pendiente de confirmar. Reintente la misma operación.","warning");abrirModal("modalVenta");return;}carrito=[];$("formVentaRapida").reset();renderCarrito();bloquearEdicionVenta(false);actualizarSelects();$("mensajeVentaRapida").textContent="";abrirModal("modalVenta");}
function ajustarCantidadVenta(delta){const input=$("ventaCantidad");const actual=Number(input.value);input.value=String(Math.max(1,(Number.isInteger(actual)?actual:1)+delta));}
function mostrarStockInsuficiente(producto,solicitado,stock){$("stockInsuficienteProducto").textContent=producto||"Producto";$("stockInsuficienteSolicitado").textContent=String(solicitado);$("stockInsuficienteDisponible").textContent=String(stock);abrirModal("modalStockInsuficiente");}
function agregarAlCarrito(){const p=productos.find(x=>x.id===$("ventaProductoSelect").value),cantidad=Number($("ventaCantidad").value);if(!p||!Number.isInteger(cantidad)||cantidad<1)return notificar("Seleccione un producto y una cantidad válida.","warning");const actual=carrito.find(x=>x.productoId===p.id),totalCantidad=cantidad+(actual?.cantidad||0),stock=Number(p.stock);if(totalCantidad>stock)return mostrarStockInsuficiente(p.nombre,totalCantidad,stock);if(actual)actual.cantidad=totalCantidad;else carrito.push({productoId:p.id,nombre:p.nombre,cantidad,precio:Number(p.precio)});renderCarrito();}
function renderCarrito(){$("carritoVenta").innerHTML=carrito.length?carrito.map((x,i)=>`<tr><td>${escapar(x.nombre)}</td><td><div class="quantity-stepper"><button type="button" class="quantity-button" aria-label="Disminuir cantidad de ${escapar(x.nombre)}" onclick="ajustarCantidadCarrito(${i},-1)">−</button><label class="visually-hidden" for="cantidad-carrito-${i}">Cantidad de ${escapar(x.nombre)}</label><input id="cantidad-carrito-${i}" class="cart-quantity" type="number" min="1" max="${productos.find(p=>p.id===x.productoId)?.stock||x.cantidad}" value="${x.cantidad}" onchange="cambiarCantidadCarrito(${i},this.value)"><button type="button" class="quantity-button" aria-label="Aumentar cantidad de ${escapar(x.nombre)}" onclick="ajustarCantidadCarrito(${i},1)">+</button></div></td><td>${dinero(x.precio*x.cantidad)}</td><td><button type="button" class="action-button" aria-label="Retirar ${escapar(x.nombre)}" onclick="quitarCarrito(${i})"><i class="bi bi-trash" aria-hidden="true"></i></button></td></tr>`).join(""):'<tr><td colspan="4" class="empty-row">Agregue productos.</td></tr>';$("ventaTotalCalculado").textContent=dinero(carrito.reduce((s,x)=>s+x.precio*x.cantidad,0));}
function cambiarCantidadCarrito(i,valor){const cantidad=Number(valor),producto=productos.find(p=>p.id===carrito[i]?.productoId),stock=Number(producto?.stock||0);if(!Number.isInteger(cantidad)||cantidad<1){notificar("La cantidad debe ser un número entero mayor o igual a 1.","warning");return renderCarrito();}if(cantidad>stock){mostrarStockInsuficiente(producto?.nombre||carrito[i]?.nombre,cantidad,stock);return renderCarrito();}carrito[i].cantidad=cantidad;renderCarrito();}
function ajustarCantidadCarrito(i,delta){const actual=carrito[i];if(!actual)return;cambiarCantidadCarrito(i,actual.cantidad+delta);}
function quitarCarrito(i){carrito.splice(i,1);renderCarrito();}
let ventaConfirmacionPendiente=null, procesandoVentaConfirmacion=false;
async function guardarVenta(e){
  e.preventDefault(); const boton=e.submitter||$("formVentaRapida").querySelector('[type="submit"]');
  if(boton.disabled)return;
  if(!carrito.length)return errorFormulario("mensajeVentaRapida",new Error("Agregue al menos un producto."));
  const c=clientes.find(x=>x.id===$("ventaClienteSelect").value);
  const datos=ventaPendiente?JSON.parse(ventaPendiente.huella):{items:carrito.map(({productoId,cantidad})=>({productoId,cantidad})),clienteId:c?.id||null,metodoPago:$("ventaMetodo").value};
  const huella=JSON.stringify(datos);
  if(ventaPendiente && ventaPendiente.huella!==huella)return errorFormulario("mensajeVentaRapida",new Error("Restaure los datos de la venta pendiente antes de reintentar."));
  ventaConfirmacionPendiente={datos,huella};
  $("confirmarVentaTotal").textContent=dinero(datos.items.reduce((s,x)=>{const p=productos.find(pp=>pp.id===x.productoId);return s+Number(p?.precio||0)*Number(x.cantidad);},0));
  $("errorConfirmarVenta").textContent="";
  $("procesandoConfirmarVenta").hidden=true;
  const btnC=$("btnConfirmarVenta"); btnC.disabled=false; btnC.textContent="Confirmar venta";
  $("btnCancelarConfirmarVenta").disabled=false;
  abrirModal("modalConfirmarVenta");
}
async function confirmarVentaModal(){
  if(procesandoVentaConfirmacion||!ventaConfirmacionPendiente)return;
  procesandoVentaConfirmacion=true;
  const btnC=$("btnConfirmarVenta"), btnCancelar=$("btnCancelarConfirmarVenta");
  btnC.disabled=true; btnCancelar.disabled=true; $("procesandoConfirmarVenta").hidden=false; btnC.textContent="Procesando…";
  const {datos,huella}=ventaConfirmacionPendiente;
  try{
    if(!ventaPendiente){ventaPendiente={huella,clave:crypto.randomUUID()};persistirPendiente();}
    bloquearEdicionVenta(true);
    const r=await servicios.ventas.registrarVenta({...datos,claveIdempotencia:ventaPendiente.clave});
    ventaPendiente=null;persistirPendiente();cerrarModal("modalConfirmarVenta");cerrarModal("modalVenta");notificar(`Venta ${r.codigo} registrada por ${dinero(r.total)}.`);
    ventaConfirmacionPendiente=null;
    try{await Promise.all([cargarProductos(),cargarVentas(),cargarAlertas()]);}catch{notificar("Venta registrada. Actualice la página para consultar los datos.","warning");}
  }catch(err){
    if(["invalid-argument","failed-precondition","permission-denied","not-found","already-exists","firestore/permission-denied"].includes(err.code)){ventaPendiente=null;persistirPendiente();bloquearEdicionVenta(false);}
    $("errorConfirmarVenta").textContent=err.message||"No se pudo confirmar la venta.";
    errorFormulario("mensajeVentaRapida",new Error(err.message||"No se pudo confirmar la venta."));
  }finally{
    procesandoVentaConfirmacion=false; btnC.disabled=false; btnCancelar.disabled=false; $("procesandoConfirmarVenta").hidden=true; btnC.textContent="Confirmar venta";
  }
}
function cerrarModalConfirmarVenta(){ if(procesandoVentaConfirmacion)return; ventaConfirmacionPendiente=null; cerrarModal("modalConfirmarVenta"); }
async function cargarVentas(){ventas=await servicios.ventas.listar(esAdmin());filtrarVentas();actualizarResumen();}
function filtrarVentas(){
  const texto=normalizar($("filtroVentaTexto").value),dia=$("filtroVentaFecha").value,estado=$("filtroVentaEstado").value;
  const lista=ventas.filter(v=>{
    const cliente=clientes.find(c=>c.id===v.clienteId);
    const buscable=normalizar(`${codigoVentaVisible(v)} ${v.clienteNombre||""} ${cliente?.dni||""} ${v.vendedor||""}`);
    return (!texto||buscable.includes(texto))&&(!dia||fechaDia(v.fecha)===dia)&&(!estado||v.estado===estado);
  });
  ventasFiltradas=lista;
  paginaVentas=1;
  renderPaginaVentas();
  actualizarContador("estadoVentas",lista.length,ventas.length,"venta","ventas");
}
function renderPaginaVentas(){
  const total=ventasFiltradas.length,paginas=Math.max(1,Math.ceil(total/tamanoPaginaVentas));
  paginaVentas=Math.min(Math.max(1,paginaVentas),paginas);
  const inicio=(paginaVentas-1)*tamanoPaginaVentas,pagina=ventasFiltradas.slice(inicio,inicio+tamanoPaginaVentas);
  const mensaje=!ventas.length?"Aún no hay ventas registradas.":"No se encontraron ventas con los criterios seleccionados.";
  $("tablaHistorialVentas").innerHTML=pagina.length?pagina.map(v=>`<tr><td>${fecha(v.fecha)}</td><td>${escapar(codigoVentaVisible(v))}</td><td>${escapar(v.clienteNombre)}</td><td>${escapar(v.vendedor)}</td><td class="cell-right">${dinero(v.total)}</td><td>${escapar(v.metodoPago)}</td><td>${estadoHtml(v.estado)}</td><td><button type="button" class="action-button" data-action="verDetalleVenta" data-id="${escapar(v.id)}">Detalle</button>${esAdmin()&&v.estado!=="Anulada"?` <button type="button" class="action-button danger" data-action="anularVenta" data-id="${escapar(v.id)}">Anular</button>`:""}</td></tr>`).join(""):`<tr><td colspan="8" class="empty-row">${mensaje}</td></tr>`;
  $("paginaVentas").textContent=`Página ${paginaVentas} de ${paginas}`;
  $("ventasPaginaAnterior").disabled=paginaVentas===1;
  $("ventasPaginaSiguiente").disabled=paginaVentas===paginas;
  $("paginacionVentas").hidden=total===0;
}
function cambiarPaginaVentas(delta){paginaVentas+=delta;renderPaginaVentas();}
function verDetalleVenta(id){const v=ventas.find(x=>x.id===id);if(!v)return;$("detalleVentaCodigo").textContent=codigoVentaVisible(v);$("detalleVentaEstado").innerHTML=estadoHtml(v.estado||"Sin estado");$("detalleVentaFecha").textContent=fecha(v.fecha);$("detalleVentaCliente").textContent=v.clienteNombre||"Público general";$("detalleVentaVendedor").textContent=v.vendedor||"Sin dato";$("detalleVentaPago").textContent=v.metodoPago||"Sin dato";$("detalleVentaEstadoTexto").textContent=v.estado||"Sin dato";$("detalleVentaItems").innerHTML=(v.items||[]).length?(v.items||[]).map(x=>`<tr><td data-label="Producto">${escapar(x.nombre)}</td><td data-label="Cantidad">${Number(x.cantidad)}</td><td data-label="Precio unitario">${dinero(x.precioUnitario)}</td><td data-label="Subtotal">${dinero(x.subtotal)}</td></tr>`).join(""):'<tr><td colspan="4" class="empty-row">Sin productos registrados.</td></tr>';$("detalleVentaTotal").textContent=dinero(v.total);const anulada=v.estado==="Anulada";$("detalleVentaAnulacion").hidden=!anulada;if(anulada){$("detalleVentaMotivo").textContent=v.motivoAnulacion||"Sin motivo registrado";$("detalleVentaFechaAnulacion").textContent=v.fechaAnulacion?fecha(v.fechaAnulacion):"Sin fecha registrada";$("detalleVentaAnuladoPor").textContent=v.anuladoPor||v.anuladoPorId||"Sin dato";}abrirModal("modalDetalleVenta");}
let ventaAnulacionPendiente=null, procesandoAnulacion=false;
async function anularVenta(id){ventaAnulacionPendiente=id; $("motivoAnulacionVenta").value=""; $("errorAnularVenta").textContent=""; $("procesandoAnularVenta").hidden=true; const b=$("btnConfirmarAnularVenta"); b.disabled=false; b.textContent="Confirmar anulación"; $("btnCancelarAnularVenta").disabled=false; abrirModal("modalAnularVenta");}
async function confirmarAnulacionModal(){
  if(procesandoAnulacion||!ventaAnulacionPendiente)return;
  const motivo=$("motivoAnulacionVenta").value.trim();
  if(motivo.length<5){$("errorAnularVenta").textContent="Ingrese un motivo válido (mínimo 5 caracteres).";return;}
  procesandoAnulacion=true; const b=$("btnConfirmarAnularVenta"), c=$("btnCancelarAnularVenta"); b.disabled=true;c.disabled=true;$("procesandoAnularVenta").hidden=false;b.textContent="Procesando…";
  try{await servicios.ventas.anular(ventaAnulacionPendiente,motivo);notificar("Venta anulada y stock restituido.");cerrarModal("modalAnularVenta");ventaAnulacionPendiente=null;try{await Promise.all([cargarVentas(),cargarProductos(),cargarAlertas()]);}catch{notificar("Venta anulada. Actualice la página para consultar los datos.","warning");}}catch(err){$("errorAnularVenta").textContent=err.message||"No se pudo anular.";}finally{procesandoAnulacion=false;b.disabled=false;c.disabled=false;$("procesandoAnularVenta").hidden=true;b.textContent="Confirmar anulación";}
}
function cerrarModalAnularVenta(){if(procesandoAnulacion)return;ventaAnulacionPendiente=null;cerrarModal("modalAnularVenta");}

async function cargarAlertas(){const snap=await getDocs(query(collection(db,"alertas"),orderBy("fecha","desc"),limit(1000)));alertas=snap.docs.map(d=>({id:d.id,...d.data()}));renderAlertas();}
function renderAlertas(){
  const f=$("filtroAlerta").value,lista=alertas.filter(a=>!f||a.estado===f);
  $("tablaAlertas").innerHTML=lista.length?lista.map(a=>{
    const accion = a.leida
      ? '<span class="status-badge active">Leída</span>'
      : (esAdmin() ? `<button type="button" class="action-button" data-action="marcarAlertaLeida" data-id="${escapar(a.id)}">Marcar como leído</button>` : '');
    return `<tr><td>${escapar(a.productoNombre)}</td><td>${escapar(a.tipo)}</td><td>${Number(a.stock)}</td><td>${Number(a.stockMinimo)}</td><td>${estadoHtml(a.estado)} ${accion}</td></tr>`;
  }).join(""):'<tr><td colspan="5" class="empty-row">No hay alertas en este estado.</td></tr>';
  actualizarContador("estadoAlertas",lista.length,alertas.length,"alerta","alertas");
}
async function marcarAlertaLeida(id){try{await updateDoc(doc(db,"alertas",id),{leida:true,fechaLectura:serverTimestamp()});await cargarAlertas();notificar("Alerta marcada como leída.");}catch(err){notificar(err.message||"No se pudo actualizar la alerta.","danger");}}
function actualizarResumen(){$("totalProductos").textContent=productos.length;$("totalUsuarios").textContent=esAdmin()?usuarios.length:"—";$("totalProveedores").textContent=esAdmin()?proveedores.length:"—";const hoy=fechaDia(new Date());$("totalVentasDia").textContent=ventas.filter(v=>v.estado==="Confirmada"&&fechaDia(v.fecha)===hoy).length;}
function ventasPeriodoReporte(){const inicio=$("reporteFechaInicio").value,fin=$("reporteFechaFin").value;let lista=ventas.filter(v=>v.estado==="Confirmada");if(!esAdmin())lista=lista.filter(v=>v.vendedorId===sesion.id);const vendedor=$("reporteVendedor")?.value;if(esAdmin()&&vendedor)lista=lista.filter(v=>v.vendedorId===vendedor);if(inicio){const d0=new Date(inicio+"T00:00:00");lista=lista.filter(v=>{const f=typeof v.fecha?.toDate==="function"?v.fecha.toDate():new Date(v.fecha||0);return f>=d0;});}if(fin){const d1=new Date(fin+"T23:59:59");lista=lista.filter(v=>{const f=typeof v.fecha?.toDate==="function"?v.fecha.toDate():new Date(v.fecha||0);return f<=d1;});}return lista;}
function aplicarFiltrosReporte(){cargarReporte();}
function limpiarFiltrosReporte(){$("reporteFechaInicio").value="";$("reporteFechaFin").value="";if($("reporteVendedor"))$("reporteVendedor").value="";cargarReporte();}
function filtroRapidoReporte(tipo){const hoy=new Date();const toIso=d=>{const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"America/Lima",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(d).map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}`;};let inicio,fin; if(tipo==="hoy"){inicio=fin=toIso(hoy);}else if(tipo==="ayer"){const a=new Date(hoy);a.setDate(a.getDate()-1);inicio=fin=toIso(a);}else if(tipo==="semana"){const d=new Date(hoy);const day=d.getDay();const diff=d.getDate()-day+(day===0?-6:1);const l=new Date(d);l.setDate(diff);inicio=toIso(l);fin=toIso(hoy);}else if(tipo==="mes"){const y=hoy.getFullYear(),m=hoy.getMonth();inicio=toIso(new Date(y,m,1));fin=toIso(new Date(y,m+1,0));}else if(tipo==="mesAnterior"){const y=hoy.getMonth()===0?hoy.getFullYear()-1:hoy.getFullYear();const m=hoy.getMonth()===0?11:hoy.getMonth()-1;inicio=toIso(new Date(y,m,1));fin=toIso(new Date(y,m+1,0));} $("reporteFechaInicio").value=inicio;$("reporteFechaFin").value=fin;aplicarFiltrosReporte();}
async function cargarReporte(){
  if(esAdmin()&&$("reporteVendedor")){
    const actual=$("reporteVendedor").value;
    $("reporteVendedor").innerHTML='<option value="">Todos</option>'+usuarios.filter(u=>u.rol==="Vendedor"||u.rol==="vendedor"||String(u.rol).toLowerCase()==="vendedor").map(u=>`<option value="${escapar(u.id)}">${escapar(u.nombre)}</option>`).join("");
    if(actual)$("reporteVendedor").value=actual;
  }
  if(!esAdmin()&&$("campoReporteVendedor")){$("campoReporteVendedor").hidden=true;}
  const lista=ventasPeriodoReporte();ventasReporte=lista;paginaReporte=1;
  const total=lista.reduce((s,v)=>s+Number(v.total),0);
  const productosVendidos=lista.reduce((s,v)=>s+(v.items||[]).reduce((a,x)=>a+Number(x.cantidad),0),0);
  const ops=lista.length;
  $("reporteMontoTotal").textContent=dinero(total);
  $("reporteTotalOps").textContent=ops;
  $("reporteProductosVendidos").textContent=productosVendidos;
  $("reportePromedioVenta").textContent=dinero(ops?total/ops:0);
  $("reporteStockCritico").textContent=productos.filter(p=>p.estado==="Activo"&&Number(p.stock)<=Number(p.stockMinimo||0)).length;
  const mapa={};lista.forEach(v=>(v.items||[]).forEach(x=>{const k=x.nombre||x.productoId;mapa[k]=(mapa[k]||0)+Number(x.cantidad);}));const top=Object.entries(mapa).sort((a,b)=>b[1]-a[1]).slice(0,8);$("reporteTopProductos").innerHTML=top.length?top.map(([n,c])=>`<div class="category-item"><span>${escapar(n)}</span><strong>${conteo(c,"unidad","unidades")}</strong></div>`).join(""):'<p class="empty-row">Sin ventas en el periodo.</p>';
  const porVendedor={};lista.forEach(v=>{const k=v.vendedorId||"sin";if(!porVendedor[k])porVendedor[k]={nombre:v.vendedor||"Sin dato",ops:0,total:0,productos:0};porVendedor[k].ops++;porVendedor[k].total+=Number(v.total);porVendedor[k].productos+=(v.items||[]).reduce((a,x)=>a+Number(x.cantidad),0);});
  $("tablaReporteVendedores").innerHTML=Object.values(porVendedor).length?Object.values(porVendedor).map(r=>`<tr><td>${escapar(r.nombre)}</td><td>${r.ops}</td><td>${r.productos}</td><td class="cell-right">${dinero(r.total)}</td><td class="cell-right">${dinero(r.ops?r.total/r.ops:0)}</td></tr>`).join(""):'<tr><td colspan="5" class="empty-row">Sin ventas en el periodo.</td></tr>';
  renderTablaReporteVentas();
  $("estadoReporte").textContent=lista.length?`${conteo(lista.length,"venta confirmada","ventas confirmadas")} en el periodo.`:"Sin resultados para los filtros aplicados.";
  if(window.Chart){
    const labels=Object.values(porVendedor).map(r=>r.nombre);
    const data=Object.values(porVendedor).map(r=>r.total);
    graficoVentasVendedor?.destroy();
    if($("graficoVentasVendedor")){
      graficoVentasVendedor=new window.Chart($("graficoVentasVendedor"),{type:esAdmin()&&Object.keys(porVendedor).length>1?"bar":"doughnut",data:{labels,datasets:[{label:"Total vendido",data,backgroundColor:["#2949ad","#4568d8","#e9434b","#f49a3d","#188653","#6c757d"]}]},options:{responsive:true,maintainAspectRatio:false}});
    }
  }
  const categorias=productos.reduce((a,p)=>(a[p.categoria]=(a[p.categoria]||0)+1,a),{});
  $("reporteCategoriasList").innerHTML=Object.entries(categorias).map(([c,n])=>`<div class="category-item"><span>${escapar(c)}</span><strong>${conteo(n,"producto","productos")}</strong></div>`).join("");
  if(window.Chart){$("estadoGrafico").hidden=true;$("graficoCategorias").hidden=false;graficoCategorias?.destroy();graficoCategorias=new window.Chart($("graficoCategorias"),{type:"doughnut",data:{labels:Object.keys(categorias),datasets:[{data:Object.values(categorias),backgroundColor:["#2949ad","#4568d8","#e9434b","#f49a3d","#188653"]}]},options:{responsive:true,maintainAspectRatio:false}});}else{$("estadoGrafico").hidden=false;$("graficoCategorias").hidden=true;}
}

function renderTablaReporteVentas(){
  const total=ventasReporte.length,paginas=Math.max(1,Math.ceil(total/tamanoPaginaReporte));
  paginaReporte=Math.min(Math.max(1,paginaReporte),paginas);
  const inicio=(paginaReporte-1)*tamanoPaginaReporte,pagina=ventasReporte.slice(inicio,inicio+tamanoPaginaReporte);
  $("tablaReporteVentas").innerHTML=pagina.length?pagina.map(v=>`<tr><td>${fecha(v.fecha)}</td><td>${escapar(codigoVentaVisible(v))}</td><td>${escapar(v.vendedor)}</td><td>${escapar(v.clienteNombre)}</td><td class="cell-right">${dinero(v.total)}</td><td>${estadoHtml(v.estado)}</td><td><button type="button" class="action-button" data-action="verDetalleVenta" data-id="${escapar(v.id)}">Detalle</button></td></tr>`).join(""):'<tr><td colspan="7" class="empty-row">No hay ventas para los filtros seleccionados.</td></tr>';
  $("estadoReporteVentas").textContent=total?`Mostrando ${inicio+1} a ${inicio+pagina.length} de ${conteo(total,"venta","ventas")}.`:"";
  $("paginaReporte").textContent=`Página ${paginaReporte} de ${paginas}`;
  $("reportePaginaAnterior").disabled=paginaReporte===1;
  $("reportePaginaSiguiente").disabled=paginaReporte===paginas;
  $("paginacionReporte").hidden=total<=tamanoPaginaReporte;
}
function cambiarPaginaReporte(delta){paginaReporte+=delta;renderTablaReporteVentas();}

function imprimirComprobante(){
  const modal=$("modalDetalleVenta"),contenido=modal?.querySelector(".modal-content");
  if(!modal?.classList.contains("show")||!contenido)return;
  const copia=contenido.cloneNode(true);
  copia.querySelectorAll(".modal-actions,.close-button").forEach(x=>x.remove());
  copia.querySelector(".receipt-only")?.setAttribute("style","display:block");
  const css=new URL("../../css/style2.css?v=2.4.1",import.meta.url).href;
  const ventana=window.open("","_blank");
  if(!ventana){
    notificar("El navegador bloqueó la vista de impresión. Habilite las ventanas emergentes e inténtelo nuevamente.","warning");
    return;
  }
  ventana.document.open();
  ventana.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Comprobante ${escapar($("detalleVentaCodigo").textContent||"")}</title><link rel="stylesheet" href="${css}"><style>#modalDetalleVenta{flex-direction:column;align-items:center;overflow:auto}.print-toolbar{display:flex;width:min(100%,760px);justify-content:flex-end;margin-bottom:12px}@media print{.print-toolbar{display:none!important}}</style></head><body class="printing-receipt"><div id="modalDetalleVenta" class="modal show"><div class="print-toolbar"><button type="button" class="primary-button" onclick="window.print()">Imprimir o guardar como PDF</button></div>${copia.outerHTML}</div></body></html>`);
  ventana.document.close();
  ventana.addEventListener("load",()=>{ventana.focus();setTimeout(()=>ventana.print(),250);},{once:true});
}

async function iniciar(perfil){
  sesion=perfil;recuperarPendiente();aplicarPermisos();
  const modulos=[
    ["productos",cargarProductos],
    ["clientes",cargarClientes],
    ["ventas",cargarVentas],
    ["alertas",cargarAlertas],
    ...(esAdmin()?[["usuarios",cargarUsuarios],["proveedores",cargarProveedores]]:[])
  ];
  const resultados=await Promise.allSettled(modulos.map(([,cargar])=>cargar()));
  const fallidos=resultados.flatMap((resultado,i)=>resultado.status==="rejected"?[modulos[i][0]]:[]);
  const solicitada=new URLSearchParams(location.search).get("seccion")||"inicio";
  mostrarSeccion(solicitada);
  if(fallidos.length)notificar(`No se pudieron cargar: ${fallidos.join(", ")}. Los demás módulos siguen disponibles.`,"warning");
}
servicios.auth.observarSesion(perfil=>perfil?iniciar(perfil):location.replace("/pages/login.html"));
$("btn-cerrar-sesion")?.addEventListener("click",async e=>{e.preventDefault();await servicios.auth.cerrarSesion();location.replace("/pages/login.html");});
Object.assign(window,{mostrarSeccion,abrirModalProducto,editarProducto:abrirModalProducto,ajustarCampoEntero,abrirModalCliente,editarCliente:abrirModalCliente,abrirModalProveedor,editarProveedor:abrirModalProveedor,abrirModalUsuario,editarUsuario:abrirModalUsuario,abrirModalVenta,ajustarCantidadVenta,quitarCarrito,cambiarCantidadCarrito,ajustarCantidadCarrito,verDetalleVenta,cambiarPaginaVentas,cambiarPaginaReporte,imprimirComprobante,marcarAlertaLeida,anularVenta,confirmarVentaModal,confirmarAnulacionModal,aplicarFiltrosReporte,limpiarFiltrosReporte,filtroRapidoReporte,cerrarModalProducto:()=>cerrarModal("modalProducto"),cerrarModalCliente:()=>cerrarModal("modalCliente"),cerrarModalProveedor:()=>cerrarModal("modalProveedor"),cerrarModalUsuario:()=>cerrarModal("modalUsuario"),cerrarModalVenta:()=>cerrarModal("modalVenta"),cerrarModalDetalleVenta:()=>cerrarModal("modalDetalleVenta"),cerrarModalStockInsuficiente:()=>cerrarModal("modalStockInsuficiente"),cerrarModalConfirmarVenta, cerrarModalAnularVenta});
[["formProducto",guardarProducto],["formCliente",guardarCliente],["formProveedor",guardarProveedor],["formUsuario",guardarUsuario],["formVentaRapida",guardarVenta]].forEach(([id,fn])=>$(id)?.addEventListener("submit",fn));
[["buscarProducto","input",filtrarProductos],["categoriaFiltro","change",filtrarProductos],["vencimientoFiltro","change",filtrarProductos],["buscarCliente","input",filtrarClientes],["buscarProveedor","input",filtrarProveedores],["buscarUsuario","input",filtrarUsuarios],["filtroVentaTexto","input",filtrarVentas],["filtroVentaFecha","change",filtrarVentas],["filtroVentaEstado","change",filtrarVentas],["filtroAlerta","change",renderAlertas]].forEach(([id,ev,fn])=>$(id)?.addEventListener(ev,fn));
$("agregarProductoVenta")?.addEventListener("click",agregarAlCarrito);document.querySelectorAll(".menu-item").forEach(b=>b.addEventListener("click",()=>mostrarSeccion(b.dataset.section)));document.querySelectorAll(".modal").forEach(m=>{m.addEventListener("keydown",focusTrap);m.addEventListener("click",e=>{if(e.target===m)cerrarModal(m.id);});});document.addEventListener("keydown",e=>{if(e.key==="Escape"){const abiertos=document.querySelectorAll(".modal.show");const superior=abiertos[abiertos.length-1];if(superior)cerrarModal(superior.id);}});

const accionesFilas={editarProducto:abrirModalProducto,editarCliente:abrirModalCliente,editarProveedor:abrirModalProveedor,editarUsuario:abrirModalUsuario,verDetalleVenta,anularVenta,marcarAlertaLeida};
$("contenido-principal").addEventListener("click",e=>{const b=e.target.closest("[data-action][data-id]");if(b&&accionesFilas[b.dataset.action])accionesFilas[b.dataset.action](b.dataset.id);});
