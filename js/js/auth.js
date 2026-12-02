import { AuthService } from "../services/AuthService.js?v=2.4.1";
const authService = new AuthService();
const form = document.getElementById("task-form");
const alerta = document.getElementById("login-alerta");
try { const mensajeSesion=sessionStorage.getItem("botica_auth_error"); if(mensajeSesion){alerta.textContent=mensajeSesion;alerta.classList.remove("d-none");sessionStorage.removeItem("botica_auth_error");} } catch {}
authService.observarSesion(usuario => { if (usuario) window.location.replace("index.html"); });
form?.addEventListener("submit", async event => {
  event.preventDefault(); const boton = document.getElementById("btn-login"); alerta.classList.add("d-none"); boton.disabled = true; boton.textContent = "Verificando…";
  try { await authService.iniciarSesion(document.getElementById("login-correo").value, document.getElementById("login-pass").value); window.location.replace("index.html"); }
  catch (error) { alerta.textContent = mensajeAutenticacion(error); alerta.classList.remove("d-none"); document.getElementById("login-correo").focus(); }
  finally { boton.disabled = false; boton.textContent = "Iniciar sesión"; }
});
function mensajeAutenticacion(error) {
  const mapa = {
    "auth/invalid-credential":"Correo o contraseña incorrectos.",
    "auth/user-not-found":"Correo o contraseña incorrectos.",
    "auth/wrong-password":"Correo o contraseña incorrectos.",
    "auth/network-request-failed":"No se pudo conectar con el servicio. Verifique internet e inténtelo nuevamente.",
    "auth/too-many-requests":"Demasiados intentos. Espere unos minutos.",
    "auth/configuration-not-found":"El servicio de acceso no está disponible. Comuníquese con el administrador.",
    "auth/operation-not-allowed":"El servicio de acceso no está disponible. Comuníquese con el administrador.",
    "auth/unauthorized-domain":"Este dominio no está autorizado para el acceso. Use la dirección publicada del sistema o comuníquese con el administrador.",
    "auth/user-disabled":"La cuenta está deshabilitada. Comuníquese con el administrador.",
    "auth/invalid-email":"Ingrese un correo electrónico válido.",
    "auth/internal-error":"No fue posible iniciar sesión. Inténtelo nuevamente en unos minutos.",
    "permission-denied":"No se pudo validar el perfil. Verifique que la cuenta esté activa o comuníquese con el administrador.",
    "firestore/permission-denied":"No se pudo validar el perfil. Verifique que la cuenta esté activa o comuníquese con el administrador."
  };
  if (mapa[error?.code]) return mapa[error.code];
  if (String(error?.message || "").toLowerCase().includes("cuenta está inactiva")) {
    return "La cuenta está inactiva. Comuníquese con el administrador.";
  }
  return "No fue posible iniciar sesión. Verifique sus datos e inténtelo nuevamente.";
}
