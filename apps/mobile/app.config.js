// Config dynamique : app.json reste la source unique. La suite e2e web force
// le mode SPA, car le rendu SSR du serveur de développement Expo retient de la
// mémoire à chaque requête jusqu'à saturer le heap Node. L'export web statique
// reste vérifié séparément avec la config par défaut.
module.exports = ({ config }) => {
  if (process.env.EXPO_E2E_WEB_OUTPUT !== 'single') return config;
  return {
    ...config,
    web: {
      ...config.web,
      output: 'single',
    },
  };
};
