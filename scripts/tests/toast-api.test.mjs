import assert from "node:assert/strict";
import test from "node:test";
import {
  addToast,
  error,
  getToastSnapshot,
  info,
  registerContainer,
  removeToast,
  shouldRenderToastContainer,
  showToast,
  success,
  warning,
} from "../../artifacts/tkd365pro/src/components/ui/toastStore.ts";
import { toastApi } from "../../artifacts/tkd365pro/src/components/ui/Toast.tsx";
import { checkToastApi, validateToastApiFiles } from "../src/check-toast-api.ts";

function clearToasts() {
  for (const toast of getToastSnapshot()) removeToast(toast.id);
}

function messages() {
  return getToastSnapshot().map(({ type, message }) => ({ type, message }));
}

test("addToast supports type-first, message-first, object, and default forms", () => {
  clearToasts();
  addToast("success", "type first");
  addToast("message first", "warning");
  addToast({ type: "error", message: "object form" });
  addToast("default success");

  assert.deepEqual(messages(), [
    { type: "success", message: "type first" },
    { type: "warning", message: "message first" },
    { type: "error", message: "object form" },
    { type: "success", message: "default success" },
  ]);
  clearToasts();
});

test("showToast supports message, explicit type, object, and reversed arguments", () => {
  clearToasts();
  showToast("success message");
  showToast("warning message", "warning");
  showToast({ type: "error", message: "object message" });
  showToast("info", "reversed message");

  assert.deepEqual(messages(), [
    { type: "success", message: "success message" },
    { type: "warning", message: "warning message" },
    { type: "error", message: "object message" },
    { type: "info", message: "reversed message" },
  ]);
  clearToasts();
});

test("type helpers and compatibility aliases produce the expected types", () => {
  clearToasts();
  success("success helper");
  warning("warning helper");
  error("error helper");
  info("info helper");
  toastApi.toastSuccess("success alias");
  toastApi.toastWarning("warning alias");
  toastApi.toastError("error alias");
  toastApi.toastInfo("info alias");
  toastApi.toast("toast alias");

  assert.deepEqual(messages(), [
    { type: "success", message: "success helper" },
    { type: "warning", message: "warning helper" },
    { type: "error", message: "error helper" },
    { type: "info", message: "info helper" },
    { type: "success", message: "success alias" },
    { type: "warning", message: "warning alias" },
    { type: "error", message: "error alias" },
    { type: "info", message: "info alias" },
    { type: "success", message: "toast alias" },
  ]);
  assert.equal(toastApi.toastSuccess, toastApi.success);
  assert.equal(toastApi.toastWarning, toastApi.warning);
  assert.equal(toastApi.toastError, toastApi.error);
  assert.equal(toastApi.toastInfo, toastApi.info);
  clearToasts();
});

test("only the first mounted container renders shared toasts", () => {
  const unregisterFirst = registerContainer("first");
  const unregisterSecond = registerContainer("second");
  try {
    assert.equal(shouldRenderToastContainer("first", "first"), true);
    assert.equal(shouldRenderToastContainer("second", "first"), false);
  } finally {
    unregisterFirst();
    assert.equal(shouldRenderToastContainer("second", "second"), true);
    unregisterSecond();
  }
});

test("the project-wide source check accepts every current hook and container call", () => {
  assert.deepEqual(checkToastApi(), []);
});

test("the source check catches unknown helpers and disconnected container data", () => {
  const componentPath = "/project/artifacts/tkd365pro/src/components/ui/Toast.tsx";
  const componentSource = `
    interface ToastContainerProps { toasts?: unknown[]; removeToast?: (id: string) => void; }
    export function ToastContainer() { return null; }
    export const toastApi = { addToast() {}, removeToast() {} };
    export function useToast() { return { toasts: [], ...toastApi }; }
  `;
  const files = [{
    filePath: "/project/artifacts/tkd365pro/src/app/test.tsx",
    content: `
      import { useToast, ToastContainer } from "@/components/ui/Toast";
      const { toasts, missingHelper } = useToast();
      <ToastContainer toasts={outsideState} />;
    `,
  }];

  const errors = validateToastApiFiles(files, componentPath, componentSource);
  assert.ok(errors.some((message) => message.includes('does not export "missingHelper"')));
  assert.ok(errors.some((message) => message.includes("must also receive a remove handler")));
  assert.ok(errors.some((message) => message.includes("toasts must come from useToast()")));
});
