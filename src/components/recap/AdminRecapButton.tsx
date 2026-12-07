import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useYearRecap } from '@/hooks/useYearRecap';
import YearRecapStories from './YearRecapStories';

export default function AdminRecapButton({ studentId }: { studentId: string }) {
  const [want, setWant] = useState(false);
  const { data, isFetching, isError } = useYearRecap(studentId, want);
  useEffect(() => { if (want && isError) { toast.error('Não foi possível carregar a retrospectiva.'); setWant(false); } }, [want, isError]);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setWant(true)} disabled={want && isFetching}>
        <Sparkles className="mr-1 h-4 w-4" />{want && isFetching ? 'Carregando…' : 'Ver retrospectiva'}
      </Button>
      {want && data && <YearRecapStories recap={data} onClose={() => setWant(false)} />}
    </>
  );
}
