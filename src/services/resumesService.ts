import { supabase } from '@/lib/supabase';
import { computeFileSha256 } from '@/lib/fileHash';
import { sanitizeFilename } from '@/lib/utils';

export interface UploadedResumeInfo {
  storagePath: string;
  filename: string;
  sizeBytes: number;
  sha256: string;
}

export async function uploadResumePdf(file: File, userId: string): Promise<UploadedResumeInfo> {
  const sha256 = await computeFileSha256(file);
  const safeName = sanitizeFilename(file.name) || 'resume.pdf';
  const uniqueId = crypto.randomUUID();
  const storagePath = `${userId}/${uniqueId}-${safeName}`;

  const { error } = await supabase.storage.from('resumes').upload(storagePath, file, {
    contentType: 'application/pdf',
    upsert: false,
  });

  if (error) {
    throw new Error(`Failed to upload PDF: ${error.message}`);
  }

  return {
    storagePath,
    filename: file.name,
    sizeBytes: file.size,
    sha256,
  };
}

export async function createResumeSignedUrl(storagePath: string, expiresInSeconds = 300): Promise<string> {
  const { data, error } = await supabase.storage
    .from('resumes')
    .createSignedUrl(storagePath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message ?? 'Could not create secure PDF preview link.');
  }

  return data.signedUrl;
}
