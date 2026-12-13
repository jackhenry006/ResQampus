import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import { useTheme } from '../theme/ThemeContext';

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

export default function AnalyticsCharts({ analytics }) {
  const { isDark } = useTheme();

  if (!analytics) return null;

  const categories = analytics.tickets_per_category || [];
  const departments = analytics.tickets_per_department || [];
  const urgency = analytics.urgency_distribution || { Critical: 0, High: 0, Medium: 0, Low: 0 };
  const ratings = analytics.feedback_per_department || [];

  // Light Mode uses exact --chart-tick / --chart-grid / --chart-tooltip-* tokens;
  // Dark Mode stays unchanged (#D4D4D4 / #FC4A0A / #FFFFFF).
  const tickColor = isDark ? '#D4D4D4' : '#555555';
  const gridColor = isDark ? 'rgba(255, 255, 255, 0.1)' : '#F0E6D6';
  const legendColor = isDark ? '#FFFFFF' : '#222222';
  const tooltipConfig = isDark
    ? {}
    : {
        backgroundColor: '#FFFFFF',
        borderColor: '#EFE3D0',
        borderWidth: 1,
        titleColor: '#222222',
        bodyColor: '#222222',
      };

  const barOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: tooltipConfig,
    },
    scales: {
      x: {
        ticks: { color: tickColor },
        grid: { color: gridColor },
      },
      y: {
        beginAtZero: true,
        ticks: { precision: 0, color: tickColor },
        grid: { color: gridColor },
      },
    },
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {/* Tickets per Category */}
      <div className="card border border-black/15 p-5 shadow-sm">
        <h4 className="text-sm font-bold text-black">Tickets per Category</h4>
        <div className="mt-3 h-56">
          <Bar
            options={barOptions}
            data={{
              labels: categories.map((c) => c.category.replace(/_/g, ' ')),
              datasets: [
                {
                  label: 'Tickets',
                  data: categories.map((c) => c.count),
                  backgroundColor: isDark ? '#FC4A0A' : '#FBAB57',
                  borderRadius: 6,
                },
              ],
            }}
          />
        </div>
      </div>

      {/* Tickets per Department (Open vs Resolved) */}
      <div className="card border border-black/15 p-5 shadow-sm">
        <h4 className="text-sm font-bold text-black">Tickets per Department</h4>
        <div className="mt-3 h-56">
          <Bar
            options={{
              ...barOptions,
              plugins: {
                legend: { display: true, position: 'bottom', labels: { color: legendColor } },
                tooltip: tooltipConfig,
              },
              scales: {
                x: { stacked: true, ticks: { color: tickColor }, grid: { color: gridColor } },
                y: {
                  stacked: true,
                  beginAtZero: true,
                  ticks: { precision: 0, color: tickColor },
                  grid: { color: gridColor },
                },
              },
            }}
            data={{
              labels: departments.map((d) => d.department),
              datasets: [
                {
                  label: 'Open',
                  data: departments.map((d) => d.open),
                  backgroundColor: isDark ? '#FC4A0A' : '#E6A23C',
                  borderRadius: 4,
                },
                {
                  label: 'Resolved',
                  data: departments.map((d) => d.resolved),
                  backgroundColor: isDark ? '#FFFFFF' : '#72A88B',
                  borderRadius: 4,
                },
              ],
            }}
          />
        </div>
      </div>

      {/* Urgency Level Distribution */}
      <div className="card border border-black/15 p-5 shadow-sm">
        <h4 className="text-sm font-bold text-black">Urgency Level Distribution</h4>
        <div className="mt-3 h-56 flex items-center justify-center">
          <Doughnut
            options={{
              responsive: true,
              maintainAspectRatio: false,
              plugins: {
                legend: { position: 'bottom', labels: { color: legendColor } },
                tooltip: tooltipConfig,
              },
            }}
            data={{
              labels: ['Critical', 'High', 'Medium', 'Low'],
              datasets: [
                {
                  data: [urgency.Critical || 0, urgency.High || 0, urgency.Medium || 0, urgency.Low || 0],
                  backgroundColor: isDark
                    ? ['#FC4A0A', '#FFFFFF', '#9E9E9E', '#525252']
                    : ['#D9534F', '#FBAB57', '#FEC674', '#72A88B'],
                  borderColor: isDark ? '#2B2B2B' : '#FFFFFF',
                  borderWidth: 2,
                },
              ],
            }}
          />
        </div>
      </div>

      {/* Average Feedback Score per Department */}
      <div className="card border border-black/15 p-5 shadow-sm">
        <h4 className="text-sm font-bold text-black">Average Feedback Score per Department</h4>
        <div className="mt-3 h-56">
          <Bar
            options={{
              ...barOptions,
              scales: {
                x: { ticks: { color: tickColor }, grid: { color: gridColor } },
                y: { min: 0, max: 5, ticks: { color: tickColor }, grid: { color: gridColor } },
              },
            }}
            data={{
              labels: ratings.map((r) => r.department),
              datasets: [
                {
                  label: 'Avg Rating (out of 5)',
                  data: ratings.map((r) => r.average_rating),
                  backgroundColor: isDark ? '#FC4A0A' : '#72A88B',
                  borderRadius: 6,
                },
              ],
            }}
          />
        </div>
      </div>
    </div>
  );
}
