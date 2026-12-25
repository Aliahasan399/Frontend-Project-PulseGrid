import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowUpRight,
  BellPlus,
  Briefcase,
  Info,
  LineChart as LineChartIcon,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { EChartsCoreOption } from 'echarts/core';
import { EChart } from '../../components/charts/EChart';
import { MarketChart, type MarketChartType } from '../../components/charts/MarketChart';
import { Sparkline } from '../../components/charts/Sparkline';
import { Modal } from '../../components/ui/Overlays';
import {
  Badge,
  Button,
  EmptyState,
  IconButton,
  Panel,
  Segmented,
} from '../../components/ui/Primitives';
import { INSTRUMENTS, INSTRUMENT_BY_SYMBOL } from '../../domain/catalog';
import type { Candle, PortfolioPosition } from '../../domain/types';
import { usePreferences } from '../../stores/PreferencesContext';
import { useStream, useStreamService } from '../../stores/StreamProvider';
import { useToast } from '../../stores/ToastContext';
import { baseAxis, baseTooltip, chartPalette } from '../../utils/chartTheme';
import { cx } from '../../utils/cn';
import {
  formatCompact,
  formatCurrency,
  formatNumber,
  formatPct,
  formatSigned,
  formatSignedPct,
  formatTimeShort,
} from '../../utils/format';
import './markets.css';

const RANGE_OPTIONS = [
  { value: '40', label: '40 bars' },
  { value: '70', label: '70 bars' },
  { value: '140', label: 'All' },
] as const;

type BarRange = (typeof RANGE_OPTIONS)[number]['value'];
const CHART_TYPES: Array<{ value: MarketChartType; label: string }> = [
  { value: 'candles', label: 'Candles' },
  { value: 'line', label: 'Line' },
];

export default function MarketsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { preferences, updatePreferences, resolvedTheme } = usePreferences();
  const { pushToast } = useToast();
  const stream = useStream();
  const streamService = useStreamService();

  const symbolFromUrl = (searchParams.get('symbol') ?? '').toUpperCase();
  const selectedSymbol = INSTRUMENT_BY_SYMBOL.has(symbolFromUrl) ? symbolFromUrl : 'NOVA';
  const [search, setSearch] = useState('');
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [chartType, setChartType] = useState<MarketChartType>('candles');
  const [barRange, setBarRange] = useState<BarRange>('70');
  const [compareSymbols, setCompareSymbols] = useState<string[]>([]);
  const [positionModalOpen, setPositionModalOpen] = useState(false);
  const [positionSymbol, setPositionSymbol] = useState('NOVA');
  const [positionQuantity, setPositionQuantity] = useState('10');
  const [positionPrice, setPositionPrice] = useState('');
  const [positionError, setPositionError] = useState<string | null>(null);
  const [editingSymbol, setEditingSymbol] = useState<string | null>(null);

  const palette = useMemo(() => chartPalette(resolvedTheme, preferences.accent), [resolvedTheme, preferences.accent]);
  const quotes = useMemo(() => stream.snapshot?.frame.instruments ?? [], [stream.snapshot]);
  const quoteBySymbol = useMemo(() => new Map(quotes.map((quote) => [quote.symbol, quote])), [quotes]);
  const selectedQuote = quoteBySymbol.get(selectedSymbol);
  const selectedDefinition = INSTRUMENT_BY_SYMBOL.get(selectedSymbol) ?? INSTRUMENTS[0]!;

  const selectSymbol = (symbol: string) => {
    setSearchParams({ symbol }, { replace: true });
  };

  const toggleWatchlist = (symbol: string) => {
    const inList = preferences.watchlist.includes(symbol);
    updatePreferences((current) => ({
      ...current,
      watchlist: inList
        ? current.watchlist.filter((item) => item !== symbol)
        : [...current.watchlist, symbol],
    }));
    pushToast({
      title: inList ? `${symbol} removed from watchlist` : `${symbol} added to watchlist`,
      tone: 'success',
      durationMs: 2400,
    });
  };

  const toggleCompare = (symbol: string) => {
    setCompareSymbols((current) => {
      if (current.includes(symbol)) return current.filter((item) => item !== symbol);
      if (current.length >= 3) {
        pushToast({ title: 'Compare up to three instruments', message: 'Remove one before adding another.', tone: 'warning' });
        return current;
      }
      return [...current, symbol];
    });
  };

  const filteredInstruments = INSTRUMENTS.filter((instrument) => {
    if (watchlistOnly && !preferences.watchlist.includes(instrument.symbol)) return false;
    const query = search.trim().toLowerCase();
    if (!query) return true;
    return `${instrument.symbol} ${instrument.name} ${instrument.sector}`.toLowerCase().includes(query);
  });

  // Candles are merged in the stream service; copy the array so the chart receives a fresh reference per snapshot.
  const selectedCandles: Candle[] = stream.ready ? [...streamService.getCandles(selectedSymbol)] : [];
  const limitedCandles = selectedCandles.slice(-Number(barRange));

  const compareOption = useMemo<EChartsCoreOption>(() => {
    const series = compareSymbols.map((symbol, index) => {
      const history = [...streamService.getCandles(symbol)].slice(-64);
      const base = history[0]?.close ?? 1;
      return {
        name: symbol,
        type: 'line',
        showSymbol: false,
        smooth: false,
        lineStyle: { width: 2, color: palette.series[index % palette.series.length] },
        itemStyle: { color: palette.series[index % palette.series.length] },
        data: history.map((candle) => ((candle.close - base) / base) * 100),
      };
    });
    const longest = Math.max(0, ...compareSymbols.map((symbol) => streamService.getCandles(symbol).length));
    const times = longest > 0 ? [...streamService.getCandles(compareSymbols[0] ?? selectedSymbol)].slice(-64).map((candle) => formatTimeShort(candle.time * 1000)) : [];
    return {
      animation: preferences.chartAnimations,
      grid: { left: 2, right: 10, top: 28, bottom: 2, containLabel: true },
      tooltip: {
        ...baseTooltip(palette),
        valueFormatter: (value: unknown) => `${Number(value) >= 0 ? '+' : ''}${Number(value).toFixed(2)}%`,
      },
      legend: {
        top: 0,
        right: 0,
        itemWidth: 10,
        itemHeight: 6,
        textStyle: { color: palette.muted, fontSize: 10, fontFamily: 'JetBrains Mono Variable, monospace' },
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: times,
        ...baseAxis(palette),
        splitLine: { show: false },
        axisLabel: { ...baseAxis(palette).axisLabel, interval: Math.max(0, Math.ceil(times.length / 5) - 1) },
      },
      yAxis: {
        type: 'value',
        ...baseAxis(palette),
        axisLine: { show: false },
        axisLabel: { ...baseAxis(palette).axisLabel, formatter: (value: number) => `${value > 0 ? '+' : ''}${value}%` },
      },
      series,
    };
  }, [compareSymbols, palette, preferences.chartAnimations, selectedSymbol, streamService]);

  const portfolio = useMemo(() => {
    const rows = preferences.portfolio.map((position) => {
      const quote = quoteBySymbol.get(position.symbol);
      const price = quote?.price ?? position.averagePrice;
      const marketValue = price * position.quantity;
      const costBasis = position.averagePrice * position.quantity;
      const unrealized = marketValue - costBasis;
      const unrealizedPct = costBasis > 0 ? (unrealized / costBasis) * 100 : 0;
      return { ...position, name: INSTRUMENT_BY_SYMBOL.get(position.symbol)?.name ?? position.symbol, price, marketValue, costBasis, unrealized, unrealizedPct };
    });
    const totalValue = rows.reduce((sum, row) => sum + row.marketValue, 0);
    const totalCost = rows.reduce((sum, row) => sum + row.costBasis, 0);
    const totalUnrealized = totalValue - totalCost;
    const totalUnrealizedPct = totalCost > 0 ? (totalUnrealized / totalCost) * 100 : 0;
    return { rows, totalValue, totalCost, totalUnrealized, totalUnrealizedPct };
  }, [preferences.portfolio, quoteBySymbol]);

  const allocationOption = useMemo<EChartsCoreOption>(
    () => ({
      animation: preferences.chartAnimations,
      tooltip: {
        ...baseTooltip(palette),
        trigger: 'item',
        formatter: (params: { name?: string; value?: number; percent?: number }) =>
          `${params.name ?? ''}<br/>${formatCurrency(Number(params.value ?? 0))} · ${Number(params.percent ?? 0).toFixed(1)}%`,
      },
      legend: { show: false },
      series: [
        {
          type: 'pie',
          radius: ['58%', '82%'],
          center: ['50%', '50%'],
          avoidLabelOverlap: true,
          itemStyle: { borderColor: palette.surface, borderWidth: 2, borderRadius: 3 },
          label: { show: false },
          emphasis: { scale: false },
          data: portfolio.rows.map((row, index) => ({
            name: row.symbol,
            value: Math.round(row.marketValue * 100) / 100,
            itemStyle: { color: palette.series[index % palette.series.length] },
          })),
        },
      ],
    }),
    [palette, portfolio.rows, preferences.chartAnimations],
  );

  useEffect(() => {
    if (!positionModalOpen) return;
    setPositionError(null);
    setEditingSymbol(null);
    setPositionSymbol(selectedSymbol);
    const existing = preferences.portfolio.find((position) => position.symbol === selectedSymbol);
    setPositionQuantity(existing ? String(existing.quantity) : '10');
    setPositionPrice(existing ? String(existing.averagePrice) : String(selectedQuote?.price ?? selectedDefinition.basePrice));
    // Only initialise when the modal opens; stream ticks must not overwrite user input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positionModalOpen]);

  const loadPositionForEdit = (position: PortfolioPosition) => {
    setEditingSymbol(position.symbol);
    setPositionSymbol(position.symbol);
    setPositionQuantity(String(position.quantity));
    setPositionPrice(String(position.averagePrice));
    setPositionError(null);
  };

  const savePosition = () => {
    const quantity = Number(positionQuantity);
    const price = Number(positionPrice);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000) {
      setPositionError('Quantity must be a positive number (max 1,000,000).');
      return;
    }
    if (!Number.isFinite(price) || price <= 0 || price > 1_000_000) {
      setPositionError('Average purchase price must be a positive number.');
      return;
    }
    updatePreferences((current) => {
      const exists = current.portfolio.some((position) => position.symbol === positionSymbol);
      const nextPosition: PortfolioPosition = {
        symbol: positionSymbol,
        quantity,
        averagePrice: Math.round(price * 100) / 100,
      };
      return {
        ...current,
        portfolio: exists
          ? current.portfolio.map((position) => (position.symbol === positionSymbol ? nextPosition : position))
          : [...current.portfolio, nextPosition],
      };
    });
    pushToast({ title: `Simulated position saved · ${positionSymbol}`, message: `${quantity} units at ${formatCurrency(price)} average cost.`, tone: 'success' });
    setEditingSymbol(null);
    setPositionError(null);
  };

  const removePosition = (symbol: string) => {
    updatePreferences((current) => ({
      ...current,
      portfolio: current.portfolio.filter((position) => position.symbol !== symbol),
    }));
    pushToast({ title: `${symbol} removed from simulated portfolio`, tone: 'info' });
    if (editingSymbol === symbol) setEditingSymbol(null);
  };

  const advancers = quotes.filter((quote) => quote.changePct > 0).length;
  const decliners = quotes.filter((quote) => quote.changePct < 0).length;
  const averageMove = quotes.length > 0 ? quotes.reduce((sum, quote) => sum + quote.changePct, 0) / quotes.length : 0;
  const totalVolume = quotes.reduce((sum, quote) => sum + quote.volume, 0);
  const marketIndex = stream.snapshot?.frame.aggregate.marketIndex ?? 1000;

  return (
    <div className="page page-enter">
      <header className="page-head">
        <div className="page-head-main">
          <p className="page-kicker">PulseGrid <span className="sep">/</span> Market Intelligence</p>
          <h1 className="page-title">Market Intelligence</h1>
          <p className="page-sub">
            Follow fictional instruments, inspect incremental candles, set price alerts and manage a simulated portfolio.
          </p>
        </div>
        <div className="page-head-actions">
          <Badge tone="accent" dot>Simulated session</Badge>
          <Button icon={Briefcase} onClick={() => setPositionModalOpen(true)}>
            Manage portfolio
          </Button>
        </div>
      </header>

      <div className="market-banner" role="note">
        <Info size={15} aria-hidden="true" />
        <div>
          <strong>SIMULATED MARKET DATA — NOT A LIVE EXCHANGE FEED.</strong> Every issuer, price, candle and portfolio value on
          this page is synthetic and generated locally. Nothing here is investment advice.
        </div>
      </div>

      <div className="market-stats" aria-label="Simulated market summary">
        <div className="market-stat">
          <span className="eyebrow">Market index</span>
          <strong className="mono">{formatNumber(marketIndex, 2)}</strong>
          <small>base 1,000 pts</small>
        </div>
        <div className="market-stat">
          <span className="eyebrow">Breadth</span>
          <strong className="mono">
            <span className="tone-success">{advancers} up</span> <span className="muted">/</span>{' '}
            <span className="tone-critical">{decliners} down</span>
          </strong>
          <small>of {quotes.length || INSTRUMENTS.length} instruments</small>
        </div>
        <div className="market-stat">
          <span className="eyebrow">Average move</span>
          <strong className={cx('mono', averageMove >= 0 ? 'tone-success' : 'tone-critical')}>{formatSignedPct(averageMove)}</strong>
          <small>equal-weighted session change</small>
        </div>
        <div className="market-stat">
          <span className="eyebrow">Simulated volume</span>
          <strong className="mono">{formatCompact(totalVolume, 1)}</strong>
          <small>shares across the watch universe</small>
        </div>
      </div>

      <div className="market-layout">
        <div className="market-side">
          <Panel
            eyebrow="Personal watchlist"
            title="Instruments"
            subtitle={`${preferences.watchlist.length} followed · click a star to add or remove`}
            flush
          >
            <div className="watch-toolbar">
              <div className="input-wrap">
                <Search size={14} aria-hidden="true" />
                <input
                  className="input input-sm"
                  type="search"
                  placeholder="Search symbol, name, sector"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  aria-label="Search instruments"
                />
              </div>
              <div className="chip-row">
                <button type="button" className="chip" aria-pressed={!watchlistOnly} onClick={() => setWatchlistOnly(false)}>
                  All · {INSTRUMENTS.length}
                </button>
                <button type="button" className="chip" aria-pressed={watchlistOnly} onClick={() => setWatchlistOnly(true)}>
                  Watchlist · {preferences.watchlist.length}
                </button>
              </div>
            </div>
            {filteredInstruments.length === 0 ? (
              <EmptyState
                icon={Star}
                title="No instruments match"
                description="Clear the search or switch back to all instruments to add more names to your watchlist."
                action={
                  <Button
                    size="sm"
                    onClick={() => {
                      setSearch('');
                      setWatchlistOnly(false);
                    }}
                  >
                    Show all instruments
                  </Button>
                }
              />
            ) : (
              <div className="watch-list" role="list" aria-label="Simulated instruments">
                {filteredInstruments.map((instrument) => {
                  const quote = quoteBySymbol.get(instrument.symbol);
                  const watched = preferences.watchlist.includes(instrument.symbol);
                  const selected = instrument.symbol === selectedSymbol;
                  return (
                    <div className={cx('watch-row', selected && 'is-selected')} key={instrument.symbol} role="listitem">
                      <button
                        type="button"
                        className={cx('watch-star', watched && 'is-on')}
                        aria-label={watched ? `Remove ${instrument.symbol} from watchlist` : `Add ${instrument.symbol} to watchlist`}
                        aria-pressed={watched}
                        onClick={() => toggleWatchlist(instrument.symbol)}
                      >
                        <Star size={14} fill={watched ? 'currentColor' : 'none'} aria-hidden="true" />
                      </button>
                      <button type="button" className="watch-main" onClick={() => selectSymbol(instrument.symbol)} aria-current={selected ? 'true' : undefined}>
                        <span className="watch-id">
                          <strong className="mono">{instrument.symbol}</strong>
                          <small>{instrument.name}</small>
                        </span>
                        {quote ? (
                          <span className="watch-spark" style={{ color: quote.changePct >= 0 ? 'var(--success)' : 'var(--critical)' }}>
                            <Sparkline values={quote.sparkline.slice(-18)} width={52} height={22} color="currentColor" />
                          </span>
                        ) : null}
                        <span className="watch-quote">
                          <strong className="mono">{quote ? formatCurrency(quote.price) : '—'}</strong>
                          <small className={cx('mono', quote && quote.changePct >= 0 ? 'tone-success' : 'tone-critical')}>
                            {quote ? formatSignedPct(quote.changePct) : 'waiting'}
                          </small>
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          <Panel eyebrow="Instrument details" title={`${selectedDefinition.symbol} · ${selectedDefinition.name}`} actions={<Badge tone="neutral">{selectedDefinition.sector}</Badge>}>
            {selectedQuote ? (
              <div className="instrument-detail">
                <div className="instrument-price-row">
                  <div>
                    <div className="instrument-price mono">{formatCurrency(selectedQuote.price)}</div>
                    <div className={cx('instrument-change mono', selectedQuote.changePct >= 0 ? 'tone-success' : 'tone-critical')}>
                      {selectedQuote.changePct >= 0 ? <ArrowUpRight size={14} aria-hidden="true" /> : <ArrowDownRight size={14} aria-hidden="true" />}
                      {formatSigned(selectedQuote.change)} ({formatSignedPct(selectedQuote.changePct)})
                    </div>
                  </div>
                  <span style={{ color: selectedQuote.changePct >= 0 ? 'var(--success)' : 'var(--critical)' }}>
                    <Sparkline values={selectedQuote.sparkline} width={96} height={36} color="currentColor" />
                  </span>
                </div>
                <dl className="instrument-stats">
                  <div><dt>Open</dt><dd className="mono">{formatCurrency(selectedQuote.open)}</dd></div>
                  <div><dt>Prev close</dt><dd className="mono">{formatCurrency(selectedQuote.previousClose)}</dd></div>
                  <div><dt>Day high</dt><dd className="mono">{formatCurrency(selectedQuote.dayHigh)}</dd></div>
                  <div><dt>Day low</dt><dd className="mono">{formatCurrency(selectedQuote.dayLow)}</dd></div>
                  <div><dt>Bid</dt><dd className="mono">{formatCurrency(selectedQuote.bid)}</dd></div>
                  <div><dt>Ask</dt><dd className="mono">{formatCurrency(selectedQuote.ask)}</dd></div>
                  <div><dt>Volume</dt><dd className="mono">{formatCompact(selectedQuote.volume, 1)}</dd></div>
                  <div><dt>Day range</dt><dd className="mono">{formatCurrency(selectedQuote.dayHigh - selectedQuote.dayLow)}</dd></div>
                </dl>
                <p className="instrument-desc">{selectedDefinition.description}</p>
                <label className="checkbox" style={{ marginTop: 4 }}>
                  <input
                    type="checkbox"
                    checked={compareSymbols.includes(selectedSymbol)}
                    onChange={() => toggleCompare(selectedSymbol)}
                  />
                  <span>
                    <strong>Add to comparison</strong>
                    Compare normalised performance with up to two other instruments.
                  </span>
                </label>
                <div className="btn-group" style={{ marginTop: 4 }}>
                  <Link
                    to={`/alerts?new=1&scope=instrument&target=${encodeURIComponent(selectedSymbol)}&metric=price`}
                    className="btn btn-primary btn-sm"
                  >
                    <BellPlus size={13} aria-hidden="true" /> Set price alert
                  </Link>
                  <Button size="sm" icon={Briefcase} onClick={() => setPositionModalOpen(true)}>
                    Portfolio
                  </Button>
                </div>
              </div>
            ) : (
              <div className="loading-block">
                <div className="skeleton" style={{ height: 30, width: '55%' }} />
                <div className="skeleton" style={{ height: 120 }} />
              </div>
            )}
          </Panel>
        </div>

        <div className="market-main">
          <Panel
            className="market-chart-panel"
            eyebrow="15-second synthetic candles · seeded history + live updates"
            title={`${selectedDefinition.symbol} price action`}
            subtitle={`${selectedDefinition.name} · last ${limitedCandles.length} bars · bid/ask spread modelled locally`}
            actions={
              <div className="btn-group">
                <Segmented options={CHART_TYPES} value={chartType} onChange={setChartType} ariaLabel="Chart style" size="sm" />
                <Segmented options={RANGE_OPTIONS.map((item) => ({ value: item.value, label: item.label }))} value={barRange} onChange={setBarRange} ariaLabel="Visible bar range" size="sm" />
              </div>
            }
            footer={
              <>
                <span className="sim-note">
                  <Info size={12} aria-hidden="true" /> Synthetic candles · 15s buckets · incremental series.update()
                </span>
                <span className="mono" style={{ color: 'var(--text-secondary)' }}>
                  {limitedCandles.length > 0 ? `Latest close ${formatCurrency(limitedCandles[limitedCandles.length - 1]?.close ?? 0)}` : 'Waiting for candles'}
                </span>
              </>
            }
          >
            <div className="market-chart-frame">
              <span className="chart-watermark">SIMULATED</span>
              {stream.ready && limitedCandles.length > 0 ? (
                <MarketChart
                  key={`${selectedSymbol}-${resolvedTheme}-${chartType}-${preferences.accent}-${preferences.chartGrid}`}
                  candles={limitedCandles}
                  chartType={chartType}
                  theme={resolvedTheme}
                  accent={preferences.accent}
                  showGrid={preferences.chartGrid}
                  height={392}
                  ariaLabel={`${selectedDefinition.name} simulated ${chartType === 'candles' ? 'candlestick' : 'line'} chart with volume, latest price ${formatCurrency(selectedQuote?.price ?? 0)}. Use the instrument details for an exact numeric summary.`}
                />
              ) : (
                <div className="loading-block" style={{ padding: 24 }}>
                  <div className="skeleton" style={{ height: 260 }} />
                </div>
              )}
            </div>
          </Panel>

          {compareSymbols.length > 0 ? (
            <Panel
              eyebrow="Normalised performance · % change over 64 bars"
              title="Instrument comparison"
              subtitle={compareSymbols.length < 2 ? 'Select one more instrument in its details panel to draw a comparison.' : 'Each line starts at 0% at the left edge of the visible window.'}
              actions={
                <div className="chip-row">
                  {compareSymbols.map((symbol) => (
                    <span className="chip chip-removable" key={symbol}>
                      <span className="mono">{symbol}</span>
                      <button type="button" aria-label={`Remove ${symbol} from comparison`} onClick={() => toggleCompare(symbol)}>
                        <X size={11} aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                  <Button size="sm" variant="ghost" onClick={() => setCompareSymbols([])}>
                    Clear
                  </Button>
                </div>
              }
            >
              {compareSymbols.length >= 2 ? (
                <EChart
                  option={compareOption}
                  height={236}
                  ariaLabel={`Normalised percentage performance comparison for ${compareSymbols.join(', ')}.`}
                />
              ) : (
                <EmptyState
                  icon={LineChartIcon}
                  title="One more instrument needed"
                  description="Pick another instrument and tick “Add to comparison” in its details panel."
                />
              )}
            </Panel>
          ) : null}

          <Panel
            eyebrow="Simulated holdings · no orders placed"
            title="Portfolio"
            subtitle="Unrealised profit and loss is marked against the latest simulated quote."
            actions={
              <Button size="sm" icon={Plus} onClick={() => setPositionModalOpen(true)}>
                Positions
              </Button>
            }
            flush
          >
            {portfolio.rows.length === 0 ? (
              <EmptyState
                icon={Briefcase}
                title="No simulated positions"
                description="Add a synthetic holding to track quantity, average purchase price, unrealised P/L and allocation."
                action={
                  <Button variant="primary" size="sm" icon={Plus} onClick={() => setPositionModalOpen(true)}>
                    Add position
                  </Button>
                }
              />
            ) : (
              <div className="portfolio-layout">
                <div className="portfolio-table-wrap">
                  <div className="portfolio-summary">
                    <div>
                      <span className="eyebrow">Market value</span>
                      <strong className="mono">{formatCurrency(portfolio.totalValue)}</strong>
                    </div>
                    <div>
                      <span className="eyebrow">Cost basis</span>
                      <strong className="mono">{formatCurrency(portfolio.totalCost)}</strong>
                    </div>
                    <div>
                      <span className="eyebrow">Unrealised P/L</span>
                      <strong className={cx('mono', portfolio.totalUnrealized >= 0 ? 'tone-success' : 'tone-critical')}>
                        {portfolio.totalUnrealized >= 0 ? '+' : '−'}
                        {formatCurrency(Math.abs(portfolio.totalUnrealized))} ({formatSignedPct(portfolio.totalUnrealizedPct)})
                      </strong>
                    </div>
                  </div>
                  <div className="table-wrap">
                    <table className="data-table portfolio-table">
                      <thead>
                        <tr>
                          <th>Instrument</th>
                          <th className="num">Qty</th>
                          <th className="num">Avg cost</th>
                          <th className="num">Last</th>
                          <th className="num">Value</th>
                          <th className="num">Unrealised P/L</th>
                          <th className="num">Weight</th>
                        </tr>
                      </thead>
                      <tbody>
                        {portfolio.rows.map((row) => (
                          <tr key={row.symbol}>
                            <td>
                              <button type="button" className="row-btn mono" onClick={() => selectSymbol(row.symbol)}>
                                {row.symbol}
                              </button>
                              <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{row.name}</div>
                            </td>
                            <td className="num mono">{formatNumber(row.quantity, row.quantity % 1 === 0 ? 0 : 2)}</td>
                            <td className="num mono">{formatCurrency(row.averagePrice)}</td>
                            <td className="num mono">{formatCurrency(row.price)}</td>
                            <td className="num mono">{formatCurrency(row.marketValue)}</td>
                            <td className={cx('num mono', row.unrealized >= 0 ? 'tone-success' : 'tone-critical')}>
                              {row.unrealized >= 0 ? '+' : '−'}{formatCurrency(Math.abs(row.unrealized))}
                              <div style={{ fontSize: 10 }}>{formatSignedPct(row.unrealizedPct)}</div>
                            </td>
                            <td className="num mono">{formatPct(portfolio.totalValue > 0 ? (row.marketValue / portfolio.totalValue) * 100 : 0, 1)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className="portfolio-alloc">
                  <EChart option={allocationOption} height={188} ariaLabel={`Portfolio allocation by market value: ${portfolio.rows.map((row) => `${row.symbol} ${((row.marketValue / Math.max(1, portfolio.totalValue)) * 100).toFixed(1)}%`).join(', ')}.`} />
                  <ul className="alloc-legend">
                    {portfolio.rows.map((row, index) => (
                      <li key={row.symbol}>
                        <span className="alloc-dot" style={{ background: palette.series[index % palette.series.length] }} aria-hidden="true" />
                        <span className="mono">{row.symbol}</span>
                        <span className="mono muted">{formatPct(portfolio.totalValue > 0 ? (row.marketValue / portfolio.totalValue) * 100 : 0, 1)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </Panel>
        </div>
      </div>

      <Modal
        open={positionModalOpen}
        onClose={() => setPositionModalOpen(false)}
        title="Simulated portfolio positions"
        description="Add, edit or remove synthetic holdings. No orders are routed and no real account data is used."
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPositionModalOpen(false)}>
              Close
            </Button>
            <Button variant="primary" onClick={savePosition}>
              {editingSymbol ? `Update ${editingSymbol}` : 'Save position'}
            </Button>
          </>
        }
      >
        <div className="form-section">
          <div className="form-section-title">{editingSymbol ? `Editing ${editingSymbol}` : 'Add or update a position'}</div>
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Instrument</span>
              <select className="select" value={positionSymbol} onChange={(event) => setPositionSymbol(event.target.value)}>
                {INSTRUMENTS.map((instrument) => (
                  <option key={instrument.symbol} value={instrument.symbol}>
                    {instrument.symbol} · {instrument.name}
                  </option>
                ))}
              </select>
              <span className="field-hint">Saving an existing symbol updates that position.</span>
            </label>
            <label className="field">
              <span className="field-label">Quantity</span>
              <input className="input mono" type="number" min="0.0001" step="any" value={positionQuantity} onChange={(event) => setPositionQuantity(event.target.value)} aria-invalid={Boolean(positionError)} />
            </label>
            <label className="field">
              <span className="field-label">Average purchase price (USD)</span>
              <input className="input mono" type="number" min="0.01" step="0.01" value={positionPrice} onChange={(event) => setPositionPrice(event.target.value)} aria-invalid={Boolean(positionError)} />
              <span className="field-hint">Current simulated price: {selectedQuote ? formatCurrency(selectedQuote.price) : '—'} for {selectedSymbol}.</span>
            </label>
            <div className="field" style={{ justifyContent: 'flex-end' }}>
              <span className="field-label" style={{ opacity: 0 }}>Actions</span>
              <Button variant="secondary" onClick={savePosition}>{editingSymbol ? 'Update position' : 'Save position'}</Button>
            </div>
          </div>
          {positionError ? <p className="field-error" role="alert">{positionError}</p> : null}
        </div>

        <div className="form-section" style={{ marginTop: 18 }}>
          <div className="form-section-title">Current simulated holdings · {preferences.portfolio.length}</div>
          {preferences.portfolio.length === 0 ? (
            <p className="field-hint">No positions yet. Use the form above to add one.</p>
          ) : (
            <div className="position-list">
              {preferences.portfolio.map((position) => (
                <div className="position-row" key={position.symbol}>
                  <div className="grow">
                    <strong className="mono">{position.symbol}</strong>{' '}
                    <span className="muted" style={{ fontSize: 11.5 }}>
                      {INSTRUMENT_BY_SYMBOL.get(position.symbol)?.name}
                    </span>
                    <div className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                      {position.quantity} units @ {formatCurrency(position.averagePrice)}
                    </div>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => loadPositionForEdit(position)}>
                    Edit
                  </Button>
                  <IconButton label={`Remove ${position.symbol} position`} size="sm" icon={Trash2} onClick={() => removePosition(position.symbol)} />
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
