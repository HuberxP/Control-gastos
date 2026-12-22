import { onRequestPost as __api_asesor_js_onRequestPost } from "/root/control-gastos/functions/api/asesor.js"

export const routes = [
    {
      routePath: "/api/asesor",
      mountPath: "/api",
      method: "POST",
      middlewares: [],
      modules: [__api_asesor_js_onRequestPost],
    },
  ]