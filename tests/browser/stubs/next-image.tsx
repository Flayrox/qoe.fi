/** Rendu natif : le banc n'a pas de serveur d'optimisation Next. */
export default function Image(props: Record<string, unknown>) {
  const { fill, src, alt, ...rest } = props as {
    fill?: boolean;
    src?: string;
    alt?: string;
  } & Record<string, unknown>;

  // Props propres à Next, sans équivalent HTML.
  const imgProps = { ...rest };
  delete imgProps.priority;
  delete imgProps.sizes;

  return (
    <img
      {...imgProps}
      src={typeof src === 'string' ? src : ''}
      alt={alt ?? ''}
      style={fill ? { position: 'absolute', inset: 0, width: '100%', height: '100%' } : undefined}
    />
  );
}
