import React, { useRef, useEffect, useState, useCallback } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { MAPBOX_ACCESS_TOKEN } from '../config/mapbox';

// Define Poland's bounding box coordinates (approximate)
const POLAND_BOUNDS: [number, number, number, number] = [
  14.122, // min longitude
  49.002, // min latitude
  24.145, // max longitude
  54.838  // max latitude
];

// Helper function to check if a point is within Poland's borders
const isPointInPoland = (lng: number, lat: number): boolean => {
  const [minLng, minLat, maxLng, maxLat] = POLAND_BOUNDS;
  return lng >= minLng && lng <= maxLng && lat >= minLat && lat <= maxLat;
};

// Set the access token
mapboxgl.accessToken = MAPBOX_ACCESS_TOKEN;

interface MapComponentProps {
  onMapClick: (lngLat: [number, number]) => void;
  source?: [number, number] | null;
  destination?: [number, number] | null;
  currentPosition?: [number, number] | null;
  onBorderCrossing?: (isOutside: boolean) => void;
}

const MapComponent: React.FC<MapComponentProps> = ({
  onMapClick,
  source,
  destination,
  currentPosition,
  onBorderCrossing,
}: MapComponentProps) => {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const [isMapReady, setIsMapReady] = useState(false);
  const [isOutsidePoland, setIsOutsidePoland] = useState(false);
  const prevOutsideRef = useRef<boolean>(false);
  const markers = useRef<{
    source?: mapboxgl.Marker;
    destination?: mapboxgl.Marker;
    currentPos?: mapboxgl.Marker;
  }>({});

  // Initialize map
  useEffect(() => {
    if (!mapContainer.current || map.current) return;

    console.log('Initializing map...');
    
    try {
      // Create map instance centered on Poland
      const mapInstance = new mapboxgl.Map({
        container: mapContainer.current,
        style: 'mapbox://styles/mapbox/streets-v12',
        center: [19.145, 51.919] as [number, number],  // Center of Poland
        zoom: 5.5,  // Zoom level to show all of Poland
        accessToken: MAPBOX_ACCESS_TOKEN,
        interactive: true,
        attributionControl: false,
      });

      // Disable map rotation but enable zoom
      mapInstance.dragRotate.disable();
      mapInstance.touchZoomRotate.disableRotation();
      
      // Add zoom controls
      mapInstance.addControl(new mapboxgl.NavigationControl({
        showCompass: false,
        visualizePitch: false
      }), 'top-right');

      // Handle map load
      mapInstance.once('load', () => {
        console.log('Map loaded successfully');
        map.current = mapInstance;
        
        // Set initial view to show all of Poland
        mapInstance.fitBounds(
          [
            [14.122, 49.002], // Southwest coordinates
            [24.145, 54.838]  // Northeast coordinates
          ] as mapboxgl.LngLatBoundsLike,
          {
            padding: 50,
            maxZoom: 6.5
          }
        );
        
        // Add route source and layer
        mapInstance.addSource('route', {
          type: 'geojson',
          data: {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [],
            },
          },
        });

        mapInstance.addLayer({
          id: 'route',
          type: 'line',
          source: 'route',
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#3F51B5',
            'line-width': 2,
            'line-opacity': 0.5,
            'line-dasharray': [2, 2],
          },
        });
        
        // Add flight path source and layer
        mapInstance.addSource('flight-path', {
          type: 'geojson',
          data: {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [],
            },
          },
        });

        mapInstance.addLayer({
          id: 'flight-path',
          type: 'line',
          source: 'flight-path',
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#FF5722',
            'line-width': 3,
            'line-opacity': 0.9,
          },
        });
        
        setIsMapReady(true);
      });

      // Add click handler
      mapInstance.on('click', (e) => {
        console.log('Map clicked:', [e.lngLat.lng, e.lngLat.lat]);
        onMapClick([e.lngLat.lng, e.lngLat.lat]);
      });

      // Handle errors
      mapInstance.on('error', (e) => {
        console.error('Map error:', e.error);
      });

      // Store the map instance
      map.current = mapInstance;

      // Handle window resize
      const handleResize = () => {
        if (map.current) {
          map.current.resize();
        }
      };

      window.addEventListener('resize', handleResize);

      return () => {
        console.log('Cleaning up map...');
        window.removeEventListener('resize', handleResize);
        if (map.current) {
          map.current.remove();
          map.current = null;
        }
        setIsMapReady(false);
      };
    } catch (error) {
      console.error('Failed to initialize map:', error);
    }
  }, [onMapClick]);

  // Update source marker
  useEffect(() => {
    if (!map.current || !isMapReady || !source) return;
    
    // Remove existing marker if it exists
    if (markers.current.source) {
      markers.current.source.remove();
    }
    
    // Create new marker
    const el = document.createElement('div');
    el.className = 'marker source-marker';
    el.style.width = '12px';
    el.style.height = '12px';
    el.style.backgroundColor = '#3F51B5';
    el.style.borderRadius = '50%';
    el.style.border = '2px solid white';
    el.style.boxShadow = '0 0 10px rgba(0,0,0,0.2)';
    
    markers.current.source = new mapboxgl.Marker(el)
      .setLngLat(source)
      .addTo(map.current);
    
    // Update route if both source and destination exist
    if (destination) {
      const routeSource = map.current.getSource('route') as mapboxgl.GeoJSONSource;
      if (routeSource) {
        routeSource.setData({
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: [source, destination],
          },
        });
      }
    }
    
    return () => {
      if (markers.current.source) {
        markers.current.source.remove();
        delete markers.current.source;
      }
    };
  }, [source, destination, isMapReady]);
  
  // Update destination marker
  useEffect(() => {
    if (!map.current || !isMapReady || !destination) return;
    
    // Remove existing marker if it exists
    if (markers.current.destination) {
      markers.current.destination.remove();
    }
    
    // Create new marker
    const el = document.createElement('div');
    el.className = 'marker destination-marker';
    el.style.width = '12px';
    el.style.height = '12px';
    el.style.backgroundColor = '#F44336';
    el.style.borderRadius = '50%';
    el.style.border = '2px solid white';
    el.style.boxShadow = '0 0 10px rgba(0,0,0,0.2)';
    
    markers.current.destination = new mapboxgl.Marker(el)
      .setLngLat(destination)
      .addTo(map.current);
    
    // Update route if both source and destination exist
    if (source) {
      const routeSource = map.current.getSource('route') as mapboxgl.GeoJSONSource;
      if (routeSource) {
        routeSource.setData({
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: [source, destination],
          },
        });
      }
    }
    
    return () => {
      if (markers.current.destination) {
        markers.current.destination.remove();
        delete markers.current.destination;
      }
    };
  }, [destination, source, isMapReady]);
  
  // Update current position marker and flight path
  useEffect(() => {
    if (!map.current || !isMapReady || !currentPosition) return;

    const [lng, lat] = currentPosition;
    
    // Check if current position is outside Poland
    const outside = !isPointInPoland(lng, lat);
    if (outside !== isOutsidePoland) {
      setIsOutsidePoland(outside);
      
      // Notify parent if border crossing state changed
      if (outside !== prevOutsideRef.current) {
        onBorderCrossing?.(outside);
        prevOutsideRef.current = outside;
      }
    }
    
    // Remove existing marker if it exists
    if (markers.current.currentPos) {
      markers.current.currentPos.remove();
    }
    
    // Check if current position is at or very close to destination
    const isAtDestination = destination && currentPosition && 
      Math.abs(destination[0] - currentPosition[0]) < 0.0001 && 
      Math.abs(destination[1] - currentPosition[1]) < 0.0001;

    // Create new marker with rotation
    const el = document.createElement('div');
    el.className = 'marker current-pos-marker';
    el.style.width = isAtDestination ? '32px' : '16px';
    el.style.height = isAtDestination ? '32px' : '16px';
    
    if (isAtDestination) {
      el.className = 'marker blast';
      el.style.width = '48px';
      el.style.height = '48px';
      el.innerHTML = `
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <g class="explosion">
            {/* Main explosion */}
            <path d="M12 2L15 7H19L15 12L17 17L12 15L7 17L9 12L5 7H9L12 2Z" fill="#FFC107"/>
            {/* Flames */}
            <path d="M12 5L10 8H14L12 5Z" fill="#FF5722"/>
            <path d="M12 12L10 9H14L12 12Z" fill="#FF5722"/>
            <path d="M12 9L10 12H14L12 9Z" fill="#FF9800"/>
            <path d="M8 7L6 10H10L8 7Z" fill="#FF5722"/>
            <path d="M16 7L14 10H18L16 7Z" fill="#FF5722"/>
            <path d="M8 15L10 12L8 9V15Z" fill="#FF5722"/>
            <path d="M16 15L14 12L16 9V15Z" fill="#FF5722"/>
            {/* Sparks */}
            <circle cx="12" cy="2" r="1" fill="#FFEB3B" class="spark"/>
            <circle cx="19" cy="7" r="1" fill="#FFEB3B" class="spark"/>
            <circle cx="17" cy="17" r="1" fill="#FFEB3B" class="spark"/>
            <circle cx="7" cy="17" r="1" fill="#FFEB3B" class="spark"/>
            <circle cx="5" cy="7" r="1" fill="#FFEB3B" class="spark"/>
          </g>
          <style>
            .explosion {
              transform-origin: center;
              animation: explode 1s ease-in-out infinite;
            }
            .marker.blast {
              z-index: 10;
              filter: drop-shadow(0 0 8px rgba(255, 87, 34, 0.8));
            }
            .marker.blast svg {
              filter: drop-shadow(0 0 4px rgba(255, 152, 0, 0.8));
            }
            @keyframes explode {
              0% { transform: scale(0.8); opacity: 0.8; }
              50% { transform: scale(1.1); opacity: 1; }
              100% { transform: scale(0.8); opacity: 0.8; }
            }
            .spark {
              animation: sparkle 0.5s ease-in-out infinite;
            }
            @keyframes sparkle {
              0%, 100% { opacity: 0; }
              50% { opacity: 1; }
            }
          </style>
        </svg>
      `;
    } else {
      el.style.backgroundColor = '#4CAF50';
      el.style.borderRadius = '50%';
      el.style.border = '2px solid white';
      el.style.boxShadow = '0 0 10px rgba(0,0,0,0.2)';
    }
    
    markers.current.currentPos = new mapboxgl.Marker({
      element: el,
      rotationAlignment: 'map',
      rotation: 0,
    })
      .setLngLat(currentPosition)
      .addTo(map.current);
    
    // Update flight path
    const flightPathSource = map.current.getSource('flight-path') as mapboxgl.GeoJSONSource;
    if (flightPathSource) {
      // Get current flight path coordinates
      const currentPath = (flightPathSource._data as any)?.geometry?.coordinates || [];
      
      // Add new position to flight path
      flightPathSource.setData({
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: [...currentPath, currentPosition],
        },
      });
    }
    
    return () => {
      if (markers.current.currentPos) {
        markers.current.currentPos.remove();
        delete markers.current.currentPos;
      }
    };
  }, [currentPosition, isMapReady, isOutsidePoland, onBorderCrossing]);

  // Add remaining route source and layer if they don't exist
  useEffect(() => {
    if (!map.current || !isMapReady) return;
    
    const addRemainingRoute = () => {
      if (!map.current) return;
      
      if (!map.current.getSource('remaining-route')) {
        try {
          map.current.addSource('remaining-route', {
            type: 'geojson',
            data: {
              type: 'Feature',
              properties: {},
              geometry: {
                type: 'LineString',
                coordinates: [],
              },
            },
          });

          map.current.addLayer({
            id: 'remaining-route',
            type: 'line',
            source: 'remaining-route',
            layout: {
              'line-join': 'round',
              'line-cap': 'round',
            },
            paint: {
              'line-color': '#3F51B5',
              'line-width': 4,
              'line-dasharray': [2, 2],
              'line-opacity': 0.5,
            },
          });
        } catch (error) {
          console.error('Error adding remaining route:', error);
        }
      }
    };
    
    if (map.current.isStyleLoaded()) {
      addRemainingRoute();
    } else {
      map.current.once('style.load', addRemainingRoute);
    }
    
    return () => {
      if (map.current) {
        map.current.off('style.load', addRemainingRoute);
      }
    };
  }, [isMapReady]);

  // Update route when source or destination changes
  useEffect(() => {
    if (!map.current || !isMapReady || !source || !destination) return;
    
    const updateRoutes = () => {
      if (!map.current) return;
      
      const routeSource = map.current.getSource('route') as mapboxgl.GeoJSONSource | undefined;
      const remainingRouteSource = map.current.getSource('remaining-route') as mapboxgl.GeoJSONSource | undefined;
    
      if (routeSource) {
        try {
          // Update the route data
          routeSource.setData({
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [source, destination],
            },
          });
        } catch (error) {
          console.error('Error updating route:', error);
        }
      }
      
      if (remainingRouteSource) {
        try {
          // Clear the remaining route
          remainingRouteSource.setData({
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [],
            },
          });
        } catch (error) {
          console.error('Error clearing remaining route:', error);
        }
      }
    };
    
    if (map.current.isStyleLoaded()) {
      updateRoutes();
    } else {
      const onStyleLoad = () => updateRoutes();
      map.current.once('style.load', onStyleLoad);
      return () => {
        if (map.current) {
          map.current.off('style.load', onStyleLoad);
        }
      };
    }
  }, [source, destination]);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      {isOutsidePoland && (
        <div style={{
          position: 'absolute',
          top: '10px',
          left: '50%',
          transform: 'translateX(-50%)',
          backgroundColor: 'rgba(220, 38, 38, 0.9)',
          color: 'white',
          padding: '10px 20px',
          borderRadius: '4px',
          zIndex: 1000,
          display: 'flex',
          alignItems: 'center',
          boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)'
        }}>
          <svg 
            width="20" 
            height="20" 
            viewBox="0 0 24 24" 
            fill="none" 
            stroke="currentColor" 
            strokeWidth="2" 
            strokeLinecap="round" 
            strokeLinejoin="round"
            style={{ marginRight: '8px' }}
          >
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
            <line x1="12" y1="9" x2="12" y2="13"></line>
            <line x1="12" y1="17" x2="12.01" y2="17"></line>
          </svg>
          <span>WARNING: Drone has left Polish airspace!</span>
        </div>
      )}
      <div 
        ref={mapContainer} 
        style={{
          width: '100%',
          height: '100%',
          minHeight: '400px',
          position: 'relative',
          overflow: 'hidden',
          border: isOutsidePoland ? '3px solid #ef4444' : 'none',
          boxSizing: 'border-box'
        }}
      />
    </div>
  );
};

export default MapComponent;
