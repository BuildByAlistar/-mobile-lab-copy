let savedRange = null;
const COMPANY_LOGO_PATH = "assets/logo.png";
let companyLogoDataUri = "";

function blobToDataUri(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function fetchLogoAsDataUri(source) {
  const response = await fetch(source);

  if (!response.ok) {
    throw new Error(`Failed to fetch logo: ${response.status}`);
  }

  const blob = await response.blob();
  return blobToDataUri(blob);
}

async function ensureLogoDataUri(source) {
  if (companyLogoDataUri) {
    return companyLogoDataUri;
  }

  companyLogoDataUri = await fetchLogoAsDataUri(source);
  return companyLogoDataUri;
}

async function embedLogoInRoot(root = document) {
  const logo = root.querySelector("#companyLogo");

  if (!logo) {
    return;
  }

  const currentSrc = logo.getAttribute("src") || "";

  if (currentSrc.startsWith("data:image/")) {
    companyLogoDataUri = currentSrc;
    return;
  }

  const source = currentSrc || COMPANY_LOGO_PATH;

  try {
    const dataUri = await ensureLogoDataUri(source);
    logo.setAttribute("src", dataUri);
  } catch (error) {
    console.error("Logo embed failed:", error);

    if (source !== COMPANY_LOGO_PATH) {
      try {
        const dataUri = await ensureLogoDataUri(COMPANY_LOGO_PATH);
        logo.setAttribute("src", dataUri);
      } catch (fallbackError) {
        console.error("Logo fallback embed failed:", fallbackError);
      }
    }
  }
}

function getTemplateContainer() {
  return document.getElementById("templateContainer");
}

function updateSavedRange() {
  const container = getTemplateContainer();
  const selection = window.getSelection();

  if (!container || !selection || !selection.rangeCount) {
    return;
  }

  const range = selection.getRangeAt(0);

  if (container.contains(range.commonAncestorContainer)) {
    savedRange = range.cloneRange();
  }
}

function restoreCursor() {
  if (savedRange) {
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(savedRange);
  }
}

function hideContextMenu() {
  const menu = document.getElementById("editorContextMenu");

  if (menu) {
    menu.hidden = true;
  }
}

function showContextMenu(pageX, pageY) {
  const menu = document.getElementById("editorContextMenu");

  if (!menu) {
    return;
  }

  menu.hidden = false;

  const padding = 8;
  const menuWidth = menu.offsetWidth;
  const menuHeight = menu.offsetHeight;

  const maxX = window.scrollX + window.innerWidth - menuWidth - padding;
  const maxY = window.scrollY + window.innerHeight - menuHeight - padding;

  const left = Math.max(window.scrollX + padding, Math.min(pageX, maxX));
  const top = Math.max(window.scrollY + padding, Math.min(pageY, maxY));

  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
}

function getRangeFromPoint(clientX, clientY) {
  if (document.caretRangeFromPoint) {
    return document.caretRangeFromPoint(clientX, clientY);
  }

  if (document.caretPositionFromPoint) {
    const position = document.caretPositionFromPoint(clientX, clientY);

    if (!position) {
      return null;
    }

    const range = document.createRange();
    range.setStart(position.offsetNode, position.offset);
    range.collapse(true);
    return range;
  }

  return null;
}

function focusContainerEnd() {
  const container = getTemplateContainer();

  if (!container) {
    return;
  }

  const selection = window.getSelection();
  const range = document.createRange();

  range.selectNodeContents(container);
  range.collapse(false);

  selection.removeAllRanges();
  selection.addRange(range);

  savedRange = range.cloneRange();
  container.focus();
}

function insertAtCursor(htmlBlock) {
  const container = getTemplateContainer();

  if (!container) {
    return;
  }

  restoreCursor();

  const selection = window.getSelection();

  if (!selection || !selection.rangeCount) {
    focusContainerEnd();
  }

  const activeSelection = window.getSelection();

  if (!activeSelection || !activeSelection.rangeCount) {
    return;
  }

  let range = activeSelection.getRangeAt(0);

  if (!container.contains(range.commonAncestorContainer)) {
    focusContainerEnd();
    range = window.getSelection().getRangeAt(0);
  }

  range.deleteContents();

  const temp = document.createElement("div");
  temp.innerHTML = htmlBlock;

  const fragment = document.createDocumentFragment();
  let node;
  let lastInsertedNode = null;

  while ((node = temp.firstChild)) {
    lastInsertedNode = fragment.appendChild(node);
  }

  range.insertNode(fragment);

  if (lastInsertedNode) {
    const newRange = document.createRange();
    newRange.setStartAfter(lastInsertedNode);
    newRange.collapse(true);

    activeSelection.removeAllRanges();
    activeSelection.addRange(newRange);

    savedRange = newRange.cloneRange();
  }
}

function escapeHtml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeForSingleQuote(value) {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function ensureFirebaseStorage() {
  if (!window.firebaseStorage) {
    alert("Firebase is not configured yet. Please add your Firebase config in index.html.");
    return null;
  }

  return window.firebaseStorage;
}

async function uploadFileToFirebase(file, folder) {
  const firebase = ensureFirebaseStorage();

  if (!firebase) {
    throw new Error("Firebase unavailable");
  }

  const { storage, ref, uploadBytes, getDownloadURL } = firebase;
  const fileRef = ref(storage, `${folder}/${Date.now()}-${file.name}`);

  await uploadBytes(fileRef, file);
  return getDownloadURL(fileRef);
}

function pickFiles(accept, multiple, onSelect) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = accept;
  input.multiple = multiple;
  input.style.display = "none";

  document.body.appendChild(input);

  input.addEventListener("change", async () => {
    const files = Array.from(input.files || []);

    try {
      await onSelect(files);
    } finally {
      input.remove();
    }
  });

  input.click();
}

async function insertImage() {
  hideContextMenu();

  pickFiles("image/*", true, async (files) => {
    if (!files.length) {
      return;
    }

    for (const file of files) {
      try {
        const url = await uploadFileToFirebase(file, "insert-images");

        insertAtCursor(`
          <div class="insert-block image-block">
            <img src="${url}" />
          </div>
        `);
      } catch (error) {
        console.error("Image upload failed:", error);
        alert("Image upload failed.");
        break;
      }
    }
  });
}

async function insertVideo() {
  hideContextMenu();

  pickFiles("video/mp4", true, async (files) => {
    if (!files.length) {
      return;
    }

    for (const file of files) {
      try {
        const url = await uploadFileToFirebase(file, "insert-videos");

        insertAtCursor(`
          <div class="insert-block video-block">
            <div class="video-html">
              <video controls width="100%">
                <source src="${url}" type="video/mp4">
              </video>
            </div>
            <div class="video-pdf">
              <a href="${url}" target="_blank" class="video-link">
                Click to View Demo Video
              </a>
            </div>
          </div>
        `);
      } catch (error) {
        console.error("Video upload failed:", error);
        alert("Video upload failed.");
        break;
      }
    }
  });
}

function normalizeUrl(value) {
  const trimmed = value.trim();

  if (!trimmed) {
    return "";
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  return `https://${trimmed}`;
}

function insertWebsiteLink() {
  hideContextMenu();

  const inputUrl = prompt("Enter website URL:");

  if (inputUrl === null) {
    return;
  }

  const url = normalizeUrl(inputUrl);

  if (!url) {
    alert("Please enter a valid URL.");
    return;
  }

  insertAtCursor(`
    <div class="insert-block link-card">
      <h4>View Website</h4>
      <a href="${url}" target="_blank" class="link-button">
        Tap to View
      </a>
    </div>
  `);
}

function insertLoginCredentials() {
  hideContextMenu();

  const username = prompt("Enter username:");

  if (username === null) {
    return;
  }

  const password = prompt("Enter password:");

  if (password === null) {
    return;
  }

  const safeUsername = escapeHtml(username);
  const safePassword = escapeHtml(password);
  const jsUsername = escapeForSingleQuote(username);
  const jsPassword = escapeForSingleQuote(password);

  insertAtCursor(`
    <div class="insert-block login-box">
      <p><strong>Username:</strong> ${safeUsername}</p>
      <button type="button" onclick="copyText('${jsUsername}')">Copy Username</button>
      <p><strong>Password:</strong> ${safePassword}</p>
      <button type="button" onclick="copyText('${jsPassword}')">Copy Password</button>
    </div>
  `);
}

function copyText(value) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(value).then(
      () => alert("Copied!"),
      () => alert("Copied!")
    );
    return;
  }

  const helper = document.createElement("textarea");
  helper.value = value;
  document.body.appendChild(helper);
  helper.select();
  document.execCommand("copy");
  helper.remove();
  alert("Copied!");
}

function setupEditorInteractions() {
  const container = getTemplateContainer();

  if (!container) {
    return;
  }

  ["click", "keyup", "mouseup"].forEach((eventName) => {
    container.addEventListener(eventName, updateSavedRange);
  });

  container.addEventListener("contextmenu", (event) => {
    event.preventDefault();

    const range = getRangeFromPoint(event.clientX, event.clientY);

    if (range && container.contains(range.commonAncestorContainer)) {
      savedRange = range.cloneRange();
      showContextMenu(event.pageX, event.pageY);
      return;
    }

    hideContextMenu();
  });

  document.addEventListener("click", (event) => {
    const menu = document.getElementById("editorContextMenu");

    if (!menu || menu.hidden) {
      return;
    }

    if (!menu.contains(event.target)) {
      hideContextMenu();
    }
  });

  window.addEventListener("scroll", hideContextMenu);
  window.addEventListener("resize", hideContextMenu);

  focusContainerEnd();
  embedLogoInRoot();
}

function newBlankDocument() {
  const container = getTemplateContainer();

  if (!container) {
    return;
  }

  container.innerHTML = "<p><br></p>";
  focusContainerEnd();
  hideContextMenu();
}

async function loadTemplate(name) {
  const response = await fetch(`templates/${name}.html`);
  const html = await response.text();

  document.getElementById("templateContainer").innerHTML = replaceSmartFields(html);
  focusContainerEnd();
}

function printDocument() {
  window.print();
}

async function saveHTML() {
  const previewRoot = document.getElementById("previewArea");

  if (!previewRoot || !previewRoot.querySelector(".document")) {
    alert("Please load a template before downloading HTML.");
    return;
  }

  await embedLogoInRoot(document);

  const exportRoot = previewRoot.cloneNode(true);
  exportRoot.querySelectorAll("[contenteditable]").forEach((node) => {
    node.removeAttribute("contenteditable");
  });

  await embedLogoInRoot(exportRoot);

  const templateContainer = exportRoot.querySelector("#templateContainer");

  if (templateContainer) {
    const videoLinkContainer = templateContainer.querySelector("#videoLinkContainer");
    const videoAnchor = videoLinkContainer?.querySelector("a[href]");

    if (videoLinkContainer && videoAnchor) {
      const videoUrl = videoAnchor.getAttribute("href");

      if (videoUrl) {
        videoLinkContainer.outerHTML = `
          <div class="insert-block video-block">
            <div class="video-html">
              <video controls width="100%">
                <source src="${videoUrl}" type="video/mp4">
                Your browser does not support video playback.
              </video>
            </div>
            <div class="video-pdf">
              <a href="${videoUrl}" target="_blank" class="video-link">
                Click to View Demo Video
              </a>
            </div>
          </div>
        `;
      }
    }

    templateContainer
      .querySelectorAll("input[type='file'], .upload-btn, .video-upload, .upload-controls, .temporary-upload-container, button[onclick*='uploadVideo']")
      .forEach((node) => node.remove());
  }

  const contextMenu = exportRoot.querySelector("#editorContextMenu");
  if (contextMenu) {
    contextMenu.remove();
  }

  const content = exportRoot.innerHTML.trim();

  try {
    const response = await fetch("brand/brand.css");
    const css = await response.text();

    const fullDocument = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>BuildByAlistar Document</title>
  <style>${css}</style>
</head>
<body class="standalone-export">
  <main class="document-stage">
    ${content}
  </main>
</body>
</html>`;

    const blob = new Blob([fullDocument], { type: "text/html" });
    const link = document.createElement("a");
    const objectUrl = URL.createObjectURL(blob);

    link.href = objectUrl;
    link.download = "BuildByAlistar-Document.html";
    link.click();

    URL.revokeObjectURL(objectUrl);
  } catch (error) {
    console.error("Failed to export standalone HTML:", error);
    alert("Failed to generate standalone HTML. Please try again.");
  }
}

function replaceSmartFields(html) {
  const today = new Date();
  const formattedDate = today.toLocaleDateString();

  const invoiceNumber = "INV-" + Date.now();

  html = html.replaceAll("{{DATE}}", formattedDate);
  html = html.replaceAll("{{INVOICE_NUMBER}}", invoiceNumber);

  return html;
}

async function uploadVideo() {
  const fileInput = document.getElementById("videoUpload");
  const file = fileInput?.files?.[0];

  if (!file) {
    alert("Please select a video file.");
    return;
  }

  if (!window.firebaseStorage) {
    alert("Firebase is not configured yet. Please add your Firebase config in index.html.");
    return;
  }

  const { storage, ref, uploadBytes, getDownloadURL } = window.firebaseStorage;

  const videoRef = ref(storage, "demo-videos/" + Date.now() + "-" + file.name);

  try {
    await uploadBytes(videoRef, file);

    const downloadURL = await getDownloadURL(videoRef);

    document.getElementById("videoLinkContainer").innerHTML = `
      <a href="${downloadURL}" target="_blank">
        Click to View Demo Video
      </a>
    `;

    alert("Video uploaded successfully!");
  } catch (error) {
    console.error("Upload failed:", error);
    alert("Video upload failed.");
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", setupEditorInteractions);
} else {
  setupEditorInteractions();
}
