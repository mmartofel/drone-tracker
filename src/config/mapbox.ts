// Get your access token from environment variables
const MAPBOX_ACCESS_TOKEN = process.env.REACT_APP_MAPBOX_ACCESS_TOKEN || '';

export const MAPBOX_STYLE = 'mapbox://styles/mapbox/streets-v12';

// Verify the token is set
if (!MAPBOX_ACCESS_TOKEN) {
  console.error('Mapbox access token is not set. Please create a .env file with REACT_APP_MAPBOX_ACCESS_TOKEN');
} else {
  console.log('Mapbox access token is set');
}

export { MAPBOX_ACCESS_TOKEN };
