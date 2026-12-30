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

// One step lighter than the dots where 500 is too dim for text on the dark teal.
export const getTextColorClass = (color: string): string => {
  const colorMap: Record<string, string> = {
    'blue-500': 'text-blue-400',
    'green-500': 'text-green-500',
    'amber-500': 'text-amber-500',
    'red-500': 'text-red-400',
    'fuchsia-500': 'text-fuchsia-400',
  };
  return colorMap[color] || 'text-gray-400';
};
