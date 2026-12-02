// Accesibilidad

(function () {
  const FONT_KEY = "botica_font_size";
  const CONTRAST_KEY = "botica_high_contrast";

  const almacen = {
    get(clave) { try { return localStorage.getItem(clave); } catch { return null; } },
    set(clave, valor) { try { localStorage.setItem(clave, valor); } catch {} }
  };

  let currentFontSize = parseInt(almacen.get(FONT_KEY), 10) || 16;
  let isHighContrast = almacen.get(CONTRAST_KEY) === "true";

  function applySettings() {
    // Solo fijamos un tamaño si el usuario lo cambió; en 16 px respetamos
    // el tamaño de fuente configurado en el navegador.
    if (currentFontSize === 16) {
      document.documentElement.style.removeProperty("font-size");
    } else {
      document.documentElement.style.fontSize = `${currentFontSize}px`;
    }
    if (isHighContrast) {
      document.body.classList.add("wcag-high-contrast");
    } else {
      document.body.classList.remove("wcag-high-contrast");
    }
    const contraste = document.getElementById("wcag-contrast-toggle");
    if (contraste) contraste.setAttribute("aria-pressed", String(isHighContrast));
  }

  window.alterarFuente = function (delta) {
    currentFontSize = Math.min(24, Math.max(14, currentFontSize + delta));
    almacen.set(FONT_KEY, currentFontSize);
    applySettings();
  };

  window.restablecerFuente = function () {
    currentFontSize = 16;
    almacen.set(FONT_KEY, currentFontSize);
    applySettings();
  };

  window.cambiarContraste = function () {
    isHighContrast = !isHighContrast;
    almacen.set(CONTRAST_KEY, isHighContrast);
    applySettings();
    document.dispatchEvent(new Event("botica:contraste-cambiado"));
  };

  function inyectarBarraAccesibilidad() {
    if (document.getElementById("wcag-toolbar")) return;

    const bar = document.createElement("aside");
    bar.id = "wcag-toolbar";
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", "Herramientas de Accesibilidad WCAG");
    bar.innerHTML = `
      <div class="wcag-bar-container">
        <span class="wcag-label"><i class="bi bi-universal-access"></i> Accesibilidad:</span>
        <div class="wcag-buttons">
          <button type="button" class="wcag-btn" onclick="alterarFuente(2)" aria-label="Aumentar tamaño de texto (A+)" title="Aumentar texto">A+</button>
          <button type="button" class="wcag-btn" onclick="alterarFuente(-2)" aria-label="Disminuir tamaño de texto (A-)" title="Disminuir texto">A-</button>
          <button type="button" class="wcag-btn" onclick="restablecerFuente()" aria-label="Restablecer tamaño de texto (100%)" title="Tamaño original">100%</button>
          <button type="button" id="wcag-contrast-toggle" class="wcag-btn wcag-contrast-btn" onclick="cambiarContraste()" aria-label="Alto Contraste" aria-pressed="false" title="Alternar modo de alto contraste">
            <i class="bi bi-circle-half"></i> Alto Contraste
          </button>
        </div>
      </div>
    `;

    document.body.insertBefore(bar, document.querySelector(".skip-link")?.nextSibling || document.body.firstChild);
  }

  if (document.readyState === "loading" && !document.body) {
    document.addEventListener("DOMContentLoaded", () => {
      inyectarBarraAccesibilidad();
      applySettings();
    });
  } else {
    inyectarBarraAccesibilidad();
    applySettings();
  }
})();
