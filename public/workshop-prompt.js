const btn = document.getElementById("copy");
const status = document.getElementById("status");
const text = document.getElementById("prompt").textContent;
btn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(text);
  } catch (e) {
    const ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch (e2) {}
    ta.remove();
  }
  status.textContent = "הפרומפט הועתק. אפשר להדביק ב-ChatGPT או ב-Claude";
  btn.textContent = "הועתק ✓";
  setTimeout(() => { btn.textContent = "להעתקת הפרומפט"; }, 2500);
});
