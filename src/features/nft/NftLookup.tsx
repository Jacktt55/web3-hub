import { useState } from 'react';
import { Image as ImageIcon, Search } from 'lucide-react';
import { CHAINS, chainInfo } from '../../data';
import { fetchNftMetadata, type NftMetadata } from '../../lib/live';
import { isAddress } from '../../lib/format';
import type { ChainId } from '../../types';
import { useLanguage } from '../../i18n/useLanguage';
import type { TranslationKey } from '../../i18n/translations';
import CopyAddressButton from '../../components/ui/CopyAddressButton';
import DetailDrawer from '../../components/layout/DetailDrawer';

interface LookupResult {
  meta: NftMetadata;
  contract: string;
  tokenId: string;
  chain: ChainId;
}

/**
 * Public NFT lookup — any visitor can check any ERC-721 by pasting its
 * contract address + token ID. Metadata is read on-chain (tokenURI)
 * and fetched from its metadata URL. Nothing here is a personal gallery.
 */
export default function NftLookup() {
  const [chain, setChain] = useState<ChainId>('bsc');
  const [contract, setContract] = useState('');
  const [tokenId, setTokenId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<TranslationKey | null>(null);
  const { t } = useLanguage();
  const [result, setResult] = useState<LookupResult | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  async function lookup(): Promise<void> {
    const c = contract.trim();
    const id = tokenId.trim();
    if (!isAddress(c)) {
      setError('features.nft.lookup.errorInvalidContract');
      setResult(null);
      return;
    }
    if (!/^\d+$/.test(id)) {
      setError('features.nft.lookup.errorTokenId');
      setResult(null);
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const meta = await fetchNftMetadata(chain, c, id);
      if (!meta) {
        setError('features.nft.lookup.errorNotFound');
        setResult(null);
        return;
      }
      setResult({ meta, contract: c, tokenId: id, chain });
    } catch {
      setError('features.nft.lookup.errorFailed');
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="rounded-xl border border-line bg-surface p-6">
      <div className="mb-1 flex items-center gap-2.5">
        <Search className="h-5 w-5 text-accent-2" />
        <h2 className="text-lg font-bold text-white">
          {t('features.nft.lookup.title')}
        </h2>
      </div>
      <p className="mb-4 text-sm text-muted">
        {t('features.nft.lookup.description')}
      </p>

      <div className="flex flex-col gap-2.5 sm:flex-row">
        <select
          value={chain}
          onChange={(e) => setChain(e.target.value as ChainId)}
          aria-label={t('features.chain')}
          className="rounded-lg border border-line bg-bg px-3 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
        >
          {CHAINS.filter((c) =>
            ['ethereum', 'bsc', 'base', 'arbitrum', 'polygon'].includes(c.id),
          ).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <input
          value={contract}
          onChange={(e) => setContract(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void lookup();
          }}
          type="text"
          spellCheck={false}
          placeholder={t('features.nft.lookup.contractPlaceholder')}
          aria-label={t('features.contractAddress')}
          className="min-w-0 flex-1 rounded-lg border border-line bg-bg px-3.5 py-2.5 font-mono text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
        />
        <input
          value={tokenId}
          onChange={(e) => setTokenId(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void lookup();
          }}
          type="text"
          inputMode="numeric"
          placeholder={t('features.tokenId')}
          aria-label={t('features.tokenId')}
          className="w-full rounded-lg border border-line bg-bg px-3.5 py-2.5 font-mono text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 sm:w-32"
        />
        <button
          onClick={() => void lookup()}
          disabled={loading}
          className="rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:brightness-110 disabled:cursor-wait disabled:opacity-60"
        >
          {loading
            ? t('features.nft.lookup.reading')
            : t('features.nft.lookup.viewNft')}
        </button>
      </div>
      {error !== null && (
        <p className="mt-2 text-sm text-loss">{t(error)}</p>
      )}

      {result && (
        <div className="mt-5 flex flex-col gap-4 rounded-lg border border-line bg-bg p-4 sm:flex-row">
          <div className="flex h-40 w-40 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-2">
            {result.meta.image ? (
              <img
                src={result.meta.image}
                alt={result.meta.name}
                className="h-full w-full object-cover"
                loading="lazy"
              />
            ) : (
              <ImageIcon className="h-10 w-10 text-muted" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold text-white">
              {result.meta.name}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {t('features.nft.lookup.tokenLine', {
                tokenId: result.tokenId,
                chain: chainInfo(result.chain).name,
              })}
            </p>
            {result.meta.description !== '' && (
              <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-300">
                {result.meta.description}
              </p>
            )}
            {result.meta.attributes.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {result.meta.attributes.slice(0, 8).map((a) => (
                  <span
                    key={`${a.trait_type}-${a.value}`}
                    className="rounded-lg border border-line bg-surface px-2 py-1 text-[11px] text-slate-300"
                  >
                    <span className="text-muted">{a.trait_type}: </span>
                    {a.value}
                  </span>
                ))}
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <CopyAddressButton address={result.contract} />
              <button
                onClick={() => setDrawerOpen(true)}
                className="rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold text-slate-300 transition-colors hover:text-white"
              >
                {t('features.nft.lookup.viewDetails')}
              </button>
            </div>
          </div>
        </div>
      )}

      <DetailDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={result?.meta.name ?? t('features.nft.lookup.detailsTitle')}
      >
        {result && (
          <div className="space-y-4 text-sm">
            <p className="leading-relaxed text-slate-300">
              {t('features.nft.lookup.drawerNote')}
            </p>
            <dl className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">{t('features.contract')}</dt>
                <dd>
                  <CopyAddressButton address={result.contract} />
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{t('features.tokenId')}</dt>
                <dd className="font-mono text-white">{result.tokenId}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{t('features.chain')}</dt>
                <dd className="font-medium text-white">
                  {chainInfo(result.chain).name}
                </dd>
              </div>
              {result.meta.attributes.length > 0 && (
                <div>
                  <dt className="mb-1.5 text-muted">
                    {t('features.nft.lookup.traits')}
                  </dt>
                  <dd className="space-y-1.5">
                    {result.meta.attributes.map((a) => (
                      <p
                        key={`${a.trait_type}-${a.value}`}
                        className="flex justify-between gap-3 rounded-lg border border-line bg-bg px-3 py-2"
                      >
                        <span className="text-muted">{a.trait_type}</span>
                        <span className="text-white">{a.value}</span>
                      </p>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        )}
      </DetailDrawer>
    </section>
  );
}
