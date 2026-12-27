import { sendSuccess } from '@/backend/utils/responseAppRouter';
import { fetchNigerianBanks } from '@/backend/utils/banks';

export async function GET() {
  const { banks, source } = await fetchNigerianBanks();
  return sendSuccess(
    banks,
    source === 'flutterwave'
      ? 'List of banks fetched successfully'
      : 'List of banks fetched successfully (Fallback)'
  );
}
