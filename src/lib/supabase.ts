import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })
  : null;

export const RECEIPT_BUCKET = 'gcash-receipts';

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, data] = dataUrl.split(',');
  const mimeMatch = header.match(/data:([^;]+)/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  if (header.includes(';base64')) {
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }
  return new Blob([decodeURIComponent(data)], { type: mime });
}

/**
 * Uploads a GCash receipt (File or data URL) to Supabase Storage `gcash-receipts` bucket.
 * Falls back cleanly to the original data URL if storage bucket is not created yet.
 */
export async function uploadReceiptImage(params: {
  file?: File | null;
  dataUrl: string;
  fileName: string;
  userId: string;
}): Promise<string> {
  if (!supabase) return params.dataUrl;

  try {
    const safeName = (params.fileName || 'receipt.png').replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `${params.userId}/${Date.now()}_${safeName}`;
    const body = params.file ?? dataUrlToBlob(params.dataUrl);

    const { error } = await supabase.storage.from(RECEIPT_BUCKET).upload(path, body, {
      upsert: true,
      contentType: body.type || 'image/png',
    });

    if (error) {
      return params.dataUrl;
    }

    const { data: pub } = supabase.storage.from(RECEIPT_BUCKET).getPublicUrl(path);
    return pub?.publicUrl || params.dataUrl;
  } catch {
    return params.dataUrl;
  }
}
