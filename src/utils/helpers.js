export const greetingForTime = (name) => {
  const h = new Date().getHours();
  let g = "Good evening";
  if (h < 12) g = "Good morning";
  else if (h < 18) g = "Good afternoon";
  return name ? `${g}, ${name}` : g;
};

export const formatDate = (iso) =>
  new Date(iso).toLocaleDateString("en-GB");