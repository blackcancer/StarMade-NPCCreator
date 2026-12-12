/** Read-only presentation ports, with detached-read compatibility for older hosts. */
export function projectReadView(controller) {
  return typeof controller.projectView === 'function' ? controller.projectView() : controller.project();
}

/** This still invokes the complete live business-draft guard; no permission cache. */
export function businessReadView(projectUI) {
  return typeof projectUI.businessView === 'function' ? projectUI.businessView() : projectUI.businessDraft();
}
