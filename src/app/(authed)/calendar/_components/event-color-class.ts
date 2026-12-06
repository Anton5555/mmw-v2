// Full class names so Tailwind sees them (it can't build dynamic bg- classes).
export const getColorClass = (color: string): string => {
  const colorMap: Record<string, string> = {
    'blue-500': 'bg-blue-500',
    'green-500': 'bg-green-500',
    'amber-500': 'bg-amber-500',
    'red-500': 'bg-red-500',
    'fuchsia-500': 'bg-fuchsia-500',
  };
  return colorMap[color] || 'bg-gray-500';
};
