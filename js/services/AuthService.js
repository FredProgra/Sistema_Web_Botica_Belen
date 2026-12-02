import { auth, authReady, db } from "../config/firebase-config.js?v=2.4.1";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

export class AuthService {
  async iniciarSesion(correo, password) {
    const email = String(correo || "").trim().toLowerCase();
    if (!email || !password) throw new Error("Ingrese su correo y contraseña.");
    await authReady;
    const credencial = await signInWithEmailAndPassword(auth, email, password);
    try {
      return await this.obtenerPerfilValido(credencial.user);
    } catch (error) {
      await signOut(auth);
      throw error;
    }
  }

  async obtenerPerfilValido(user = auth.currentUser) {
    if (!user) throw new Error("No existe una sesión autenticada.");
    let perfilSnap;
    try {
      perfilSnap = await getDoc(doc(db, "usuario", user.uid));
    } catch (error) {
      if (error?.code === "permission-denied") {
        const fallo = new Error("No se pudo validar el perfil. Verifique que la cuenta esté activa o comuníquese con el administrador.");
        fallo.code = "permission-denied";
        throw fallo;
      }
      throw error;
    }
    if (!perfilSnap.exists()) throw new Error("La cuenta no tiene un perfil autorizado.");
    const perfil = perfilSnap.data();
    const estado = String(perfil.estado || "").toLowerCase();
    const rol = String(perfil.rol || "").toLowerCase();
    if (estado !== "activo") throw new Error("La cuenta está inactiva. Comuníquese con el administrador.");
    if (!["administrador", "vendedor"].includes(rol)) throw new Error("El perfil no tiene un rol válido.");
    return { id: user.uid, correo: user.email, nombre: perfil.nombre, username: perfil.username || "", rol: rol === "administrador" ? "Administrador" : "Vendedor", estado: "Activo" };
  }

  observarSesion(callback) {
    return onAuthStateChanged(auth, async user => {
      if (!user) return callback(null);
      try { callback(await this.obtenerPerfilValido(user)); }
      catch (error) {
        try { sessionStorage.setItem("botica_auth_error", error?.message || "La sesión ya no es válida."); } catch {}
        await this.cerrarSesion(); callback(null);
      }
    });
  }

  async cerrarSesion() { await signOut(auth); }
}
