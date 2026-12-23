import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';

export interface ChartDatum {
  name: string;
  value: number;
  color: string;
}

interface LiveAnalyticsProps {
  title: string;
  subtitle?: string;
  data: ChartDatum[];
  emptyText?: string;
}

export const LiveAnalytics: React.FC<LiveAnalyticsProps> = ({
  title,
  subtitle,
  data,
  emptyText = 'Add records to view live distribution.',
}) => {
  const total = data.reduce((sum, d) => sum + d.value, 0);

  return (
    <section className="ix-card ix-analytics">
      <div className="ix-analytics-head">
        <div>
          <h3>{title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <span className="ix-mono-pill">{total} total</span>
      </div>

      {total === 0 ? (
        <p className="ix-muted-empty">{emptyText}</p>
      ) : (
        <div className="ix-analytics-grid">
          <div className="ix-chart-box" aria-label={title}>
            <ResponsiveContainer width="100%" height={180}>
              <BarChart
                data={data}
                margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
              >
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#516259', fontSize: 11 }}
                  axisLine={{ stroke: '#e2e0d7' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#516259', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(27, 77, 62, 0.05)' }}
                  contentStyle={{
                    background: '#ffffff',
                    border: '1px solid #d7d5cb',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: '#1e2a24',
                  }}
                />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={44}>
                  {data.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <ul className="ix-legend-list">
            {data.map((item) => {
              const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
              return (
                <li key={item.name} className="ix-legend-item">
                  <span
                    className="ix-legend-swatch"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  <span className="ix-legend-name">{item.name}</span>
                  <span className="ix-legend-val">
                    {item.value}{' '}
                    <small>({pct}%)</small>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
};
