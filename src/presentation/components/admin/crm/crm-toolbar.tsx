import { Button } from "../../ui/button";
import { Input } from "../../ui/input";

const SEARCH_INPUT_ID = "crm-lead-search";

interface CrmToolbarProps {
  activeCount: number;
  totalCount: number;
  searchQuery: string;
  displayQuery: string;
  filteredCount: number;
  loading: boolean;
  onSearchQueryChange: (value: string) => void;
  onClearSearch: () => void;
  onRefresh: () => void;
}

function buildResultSummary(filteredCount: number, displayQuery: string): string {
  return filteredCount === 1
    ? `1 resultado para "${displayQuery}"`
    : `${filteredCount} resultados para "${displayQuery}"`;
}

/**
 * Cabeçalho do CRM: contagem de leads, busca por protocolo/nome/e-mail,
 * limpar filtro, atualizar e anúncio acessível do total filtrado.
 */
export function CrmToolbar({
  activeCount,
  totalCount,
  searchQuery,
  displayQuery,
  filteredCount,
  loading,
  onSearchQueryChange,
  onClearSearch,
  onRefresh,
}: CrmToolbarProps) {
  const isFiltering = displayQuery.length > 0;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
          {activeCount} lead(s) ativo(s) · {totalCount} no total
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            id={SEARCH_INPUT_ID}
            name={SEARCH_INPUT_ID}
            type="search"
            aria-label="Buscar lead por protocolo, nome ou e-mail"
            placeholder="Buscar por protocolo, nome ou e-mail..."
            value={searchQuery}
            onChange={(event) => onSearchQueryChange(event.target.value)}
            className="w-64 max-w-full"
          />
          {searchQuery.length > 0 || isFiltering ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClearSearch}
            >
              Limpar
            </Button>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={loading}
            onClick={onRefresh}
          >
            Atualizar
          </Button>
        </div>
      </div>

      {isFiltering ? (
        <p
          role="status"
          aria-live="polite"
          className="font-body text-body-sm text-on-surface-muted tabular-nums"
        >
          {buildResultSummary(filteredCount, displayQuery)}
        </p>
      ) : null}
    </>
  );
}
