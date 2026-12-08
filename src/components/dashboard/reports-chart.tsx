"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export interface DailyReports {
  day: string;
  lost: number;
  found: number;
}

export function ReportsChart({ data }: { data: DailyReports[] }) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} barGap={4} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#eceef2" />
          <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "#67738a" }} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "#67738a" }} />
          <Tooltip
            cursor={{ fill: "#f6f7f9" }}
            contentStyle={{ borderRadius: 10, border: "1px solid #d6dae2", fontSize: 12 }}
          />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="lost" name="Lost" fill="#f43f5e" radius={[4, 4, 0, 0]} maxBarSize={18} />
          <Bar dataKey="found" name="Found" fill="#229d8b" radius={[4, 4, 0, 0]} maxBarSize={18} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
