import { cookies } from 'next/headers';
import DiseasePortfolios from '@/components/dashboard/DiseasePortfolios';
import { PORTFOLIO_COOKIE, parseCollapsed } from '@/lib/portfolio';

export default async function MainDashboardPage() {
  // Read on the server so the first paint already shows the saved open/collapsed state.
  const initialCollapsed = parseCollapsed((await cookies()).get(PORTFOLIO_COOKIE)?.value);
  return <DiseasePortfolios initialCollapsed={initialCollapsed} />;
}
