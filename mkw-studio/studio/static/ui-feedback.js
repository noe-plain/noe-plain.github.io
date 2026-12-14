"use strict";
/* Short decisions/errors share one native modal; document mutations stay with callers. */
const MKWFeedback = (() => {
  let active = null,
    snackbarNode = null,
    snackbarTimer;
  function hideSnackbar() {
    clearTimeout(snackbarTimer);
    snackbarNode?.remove();
    snackbarNode = null;
  }
  function snackbar(
    message,
    { container = document.body, announce = true } = {},
  ) {
    hideSnackbar();
    // The permanent footer status is the sole announcement. The transient
    // visual surface does not steal focus or add a temporary tab stop.
    if (announce) status(message);
    snackbarNode = document.createElement("div");
    snackbarNode.id = "studioSnackbar";
    snackbarNode.setAttribute("aria-hidden", "true");
    snackbarNode.textContent = message;
    if (container !== document.body) snackbarNode.dataset.inline = "";
    container.append(snackbarNode);
    snackbarTimer = setTimeout(hideSnackbar, 4500);
  }
  function fileSaved(message) {
    const button = document.querySelector("#save");
    if (!button) return;
    if (message) {
      button.dataset.fileSaved = message;
      button.setAttribute("aria-description", message);
    } else if (button.hasAttribute("data-file-saved")) {
      delete button.dataset.fileSaved;
      button.removeAttribute("aria-description");
    }
  }
  function ask({
    title,
    message,
    confirm = "",
    destructive = false,
    trigger = document.activeElement,
  }) {
    if (active) return Promise.resolve(false);
    const dialog = document.createElement("dialog");
    dialog.id = "studioFeedbackDialog";
    dialog.setAttribute("aria-labelledby", "studioFeedbackTitle");
    dialog.setAttribute("aria-describedby", "studioFeedbackMessage");
    if (!confirm) dialog.setAttribute("role", "alertdialog");
    const heading = document.createElement("h2"),
      description = document.createElement("p"),
      actions = document.createElement("div"),
      cancel = document.createElement("button");
    heading.id = "studioFeedbackTitle";
    heading.textContent = title;
    description.id = "studioFeedbackMessage";
    description.textContent = message;
    actions.className = "studio-feedback-actions";
    cancel.type = "button";
    cancel.textContent = confirm ? "Abbrechen" : "Schliessen";
    cancel.autofocus = true;
    cancel.onclick = () => dialog.close("cancel");
    actions.append(cancel);
    if (confirm) {
      const accept = document.createElement("button");
      accept.type = "button";
      accept.dataset.feedbackConfirm = "";
      accept.textContent = confirm;
      accept.className = destructive ? "studio-destructive" : "primary";
      accept.onclick = () => dialog.close("confirm");
      actions.append(accept);
    }
    dialog.append(heading, description, actions);
    document.body.append(dialog);
    active = dialog;
    return new Promise((resolve) => {
      dialog.addEventListener(
        "close",
        () => {
          const accepted = dialog.returnValue === "confirm";
          active = null;
          dialog.remove();
          if (
            trigger?.isConnected &&
            trigger.getClientRects().length &&
            !trigger.disabled
          )
            trigger.focus({ preventScroll: true });
          resolve(accepted);
        },
        { once: true },
      );
      dialog.showModal();
    });
  }
  return Object.freeze({ ask, snackbar, hideSnackbar, fileSaved });
})();
