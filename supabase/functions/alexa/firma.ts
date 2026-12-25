// Verificación de la firma de Amazon (certificado, cadena de confianza y cuerpo de la solicitud).
import forge from 'npm:node-forge@1.3.1'
import { SkillRequestSignatureVerifier } from 'npm:ask-sdk-express-adapter@2.14.0'

export function crearVerificador() {
  // deno-lint-ignore no-explicit-any
  const v = new SkillRequestSignatureVerifier() as any
  const validarCuerpo = v._validateRequestBody.bind(v)
  // El SDK usa como clave la cadena completa de certificados. Node la acepta, pero Deno falla con
  // "invalid PEM public key" si hay más de uno, así que le damos solo la clave del primero.
  v._validateRequestBody = (pem: string, firma: string, cuerpo: string) =>
    validarCuerpo(forge.pki.publicKeyToPem(forge.pki.certificateFromPem(pem).publicKey), firma, cuerpo)
  return v
}
