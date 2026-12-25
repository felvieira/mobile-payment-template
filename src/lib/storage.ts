import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

let client: S3Client | undefined

function bucket() {
  if (!process.env.S3_BUCKET) throw new Error('S3_BUCKET não configurado')
  return process.env.S3_BUCKET
}

/** As credenciais vêm de S3_ACCESS_KEY_ID ou, sem elas, da cadeia padrão da AWS. */
function s3() {
  const { S3_ENDPOINT, S3_REGION, S3_FORCE_PATH_STYLE, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = process.env
  return (client ??= new S3Client({
    endpoint: S3_ENDPOINT || undefined,
    region: S3_REGION || 'us-east-1',
    forcePathStyle: S3_FORCE_PATH_STYLE === 'true',
    credentials:
      S3_ACCESS_KEY_ID && S3_SECRET_ACCESS_KEY
        ? { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY }
        : undefined,
  }))
}

export async function putObject(key: string, body: Uint8Array, contentType: string) {
  await s3().send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body: body, ContentType: contentType }))
}

/** Link temporário: o bucket é privado. */
export function signedUrl(key: string, expiresIn = 3600) {
  return getSignedUrl(s3(), new GetObjectCommand({ Bucket: bucket(), Key: key }), { expiresIn })
}
