// Prueba la firma con un certificado propio en el mismo Deno que usa Supabase:
//   npx deno@2.1.4 run -A scripts/probar-alexa-firma.ts
// El certificado se pone en la caché del verificador; así no se comprueba la cadena de Amazon.
import forge from 'npm:node-forge@1.3.1'
import { SkillRequestSignatureVerifier } from 'npm:ask-sdk-express-adapter@2.14.0'
import { crearVerificador } from '../supabase/functions/alexa/firma.ts'

const claves = forge.pki.rsa.generateKeyPair(2048)
const cert = forge.pki.createCertificate()
cert.publicKey = claves.publicKey
cert.sign(claves.privateKey, forge.md.sha256.create())
// Amazon entrega una cadena de varios certificados; repetirlo reproduce ese caso.
const pem = forge.pki.certificateToPem(cert).repeat(2)

const cuerpo = '{"saludo":"¿cuál es mi saldo?"}'
const md = forge.md.sha256.create().update(cuerpo, 'utf8')
const firma = forge.util.encode64(claves.privateKey.sign(md))
const url = 'https://s3.amazonaws.com/echo.api/prueba.pem'

// deno-lint-ignore no-explicit-any
const probar = async (v: any, texto: string, f = firma) => {
  v.certCache.set(url, pem)
  try { await v.verify(texto, { signaturecertchainurl: url, 'signature-256': f }); return 'aceptada' } catch (e) { return (e as Error).message }
}
console.log('SDK sin corregir:', await probar(new SkillRequestSignatureVerifier(), cuerpo))
const casos = [
  ['firma correcta', await probar(crearVerificador(), cuerpo) === 'aceptada'],
  ['cuerpo alterado', await probar(crearVerificador(), cuerpo + ' ') !== 'aceptada'],
  ['firma falsa', await probar(crearVerificador(), cuerpo, btoa('x'.repeat(256))) !== 'aceptada'],
] as const
for (const [n, ok] of casos) console.log(ok ? 'OK    ' : 'FALLA ', n)
if (casos.some(([, ok]) => !ok)) Deno.exit(1)
