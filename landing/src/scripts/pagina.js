const $ = (selector, base = document) => base.querySelector(selector);
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function show(phone, index) {
  phone.querySelectorAll("img").forEach((img, i) => img.toggleAttribute("data-activa", i === index));
}

// --- Prueba de la alarma: suena, habla con la voz del navegador y espera la respuesta. ---
const demo = $("#prueba"), demoPhone = $(".telefono", demo), button = $("button", demo), dialog = $(".prueba-dialogo", demo);
const alarm = new Audio();
alarm.preload = "none";
alarm.src = "/alarma.mp3";

function speak(text) {
  const voices = window.speechSynthesis?.getVoices() ?? [];
  const voice = ["es-CO", "es-MX", "es-US", "es"].map((lang) => voices.find((v) => v.lang.replace("_", "-").startsWith(lang))).find(Boolean);
  // Sin voz en español, el texto en pantalla cuenta lo mismo.
  if (!voice) return wait(2600);
  return Promise.race([
    new Promise((resolve) => {
      const speech = Object.assign(new SpeechSynthesisUtterance(text), { voice, lang: voice.lang, rate: 0.95, onend: resolve, onerror: resolve });
      speechSynthesis.cancel();
      speechSynthesis.speak(speech);
    }),
    wait(12000)
  ]);
}

const STEPS = {
  async listo() {
    set("suena", "", "Sonando...", true);
    show(demoPhone, 0);
    alarm.currentTime = 0;
    await alarm.play().catch(() => {});
    await wait(3000);
    alarm.pause();
    set("habla", "Rosa, es hora de tu Losartán. Toma 1 tableta. ¿Ya la tomaste?", "MediVoz habla...", true);
    await speak("Rosa, es hora de tu Losartán. Toma una tableta. ¿Ya la tomaste?");
    show(demoPhone, 1);
    set("escucha", "Te escucho.", "Decir «ya me la tomé»", false);
  },
  async escucha() {
    show(demoPhone, 2);
    set("hecho", "Listo, registré la toma de Losartán 50 mg de las 8 de la mañana.", "Oírla otra vez", false);
    await speak("Listo, registré la toma de Losartán 50 miligramos de las 8 de la mañana.");
  },
  hecho: () => STEPS.listo()
};

function set(state, text, label, isBusy) {
  demo.dataset.estado = state;
  dialog.textContent = text;
  button.textContent = label;
  // aria-disabled conserva el foco del teclado mientras suena.
  button.setAttribute("aria-disabled", String(isBusy));
}

button.hidden = false;
window.speechSynthesis?.getVoices();
button.addEventListener("click", () => button.getAttribute("aria-disabled") !== "true" && STEPS[demo.dataset.estado]());

// --- Un día: el celular gira y cambia de pantalla con el momento que se está leyendo. ---
const day = $("#dia"), dayPhone = $(".telefono", day), moments = [...day.querySelectorAll(".momento")];
let current = 0;
const reading = new IntersectionObserver((entries) => {
  const entry = entries.find((item) => item.isIntersecting);
  if (!entry) return;
  const next = moments.indexOf(entry.target);
  if (next === current) return;
  day.dataset.momento = entry.target.dataset.id;
  dayPhone.style.setProperty("--giro", `${next * 360}deg`);
  current = next;
  // La pantalla cambia cuando el celular está de espaldas.
  setTimeout(() => show(dayPhone, current), calm.matches ? 0 : 330);
}, { rootMargin: "-50% 0px -50% 0px" });
moments.forEach((moment) => reading.observe(moment));

// --- Profundidad de la portada con el puntero. ---
const scene = $(".portada-escena");
if (matchMedia("(hover: hover) and (pointer: fine)").matches && !calm.matches) {
  $(".portada").addEventListener("pointermove", (event) => {
    scene.style.setProperty("--x", (event.clientX / innerWidth - 0.5).toFixed(3));
    scene.style.setProperty("--y", (event.clientY / innerHeight - 0.5).toFixed(3));
  });
}

// --- El botón fijo aparece al pasar la portada y se quita al llegar a la descarga. ---
const fixed = $(".boton-fijo"), hiding = new Set();
const cta = new IntersectionObserver((entries) => {
  entries.forEach((entry) => (entry.isIntersecting ? hiding.add(entry.target) : hiding.delete(entry.target)));
  fixed.classList.toggle("visible", hiding.size === 0);
});
[$(".portada"), $("#prueba"), $("#descargar"), $("footer")].forEach((element) => cta.observe(element));

const share = $("[data-compartir]");
share.href += `%20${encodeURIComponent(location.origin + location.pathname)}`;
