import React, { useEffect, useRef, useState, useCallback } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { MAPBOX_ACCESS_TOKEN, MAPBOX_STYLE } from '../config/mapbox';

// Type for marker positions
type Position = [number, number];

// Component props
interface MapComponentProps {
  onMapClick?: (coordinates: Position) => void;
  source?: Position | null;
  destination?: Position | null;
  currentPosition?: Position | null;
  onBorderCrossing?: (isOutside: boolean) => void;
  route?: Position[];
  droneTrace?: Position[];
  destinationName?: string;
}

type MarkerType = 'source' | 'destination' | 'currentPos';
type MapClickHandler = (e: mapboxgl.MapMouseEvent & { lngLat: { lng: number; lat: number } }) => void;

// Set Mapbox access token
if (!MAPBOX_ACCESS_TOKEN) {
  console.error('Mapbox access token is not set. Please check your .env file');
} else {
  mapboxgl.accessToken = MAPBOX_ACCESS_TOKEN;
  console.log('Mapbox access token set successfully');
}

// Very rough polygon of Poland's borders, geofencing area
const POLAND_POLYGON = [
  [14.218131, 54.254951], // NW corner (Baltic coast, German border)
  [18.340751, 55.225258],
  [19.367973, 54.681131], // Baltic mid-coast
  [21.518546, 54.525221], 
  [23.265373, 54.517250], 
  [23.652641, 54.144092], 
  [24.05, 53.00], // E central
  [24.089347, 52.645724], 
  [23.487846, 52.319555], 
  [23.869621, 52.034916], 
  [24.05, 51.40], // SE near Ukraine
  [24.413444, 50.850342], 
  [23.877860, 50.033498], 
  [23.353263, 49.550334], 
  [23.066245, 48.893790], 
  [21.550132, 49.111810], 
  [20.384208, 49.272458], 
  [19.926902, 49.047044], 
  [18.851615, 49.305600], 
  [18.20, 49.80], // SW Carpathians
  [17.075950, 50.159475], 
  [16.394798, 49.940786], 
  [15.488426, 50.597355], 
  [14.636985, 50.809574], 
  [14.192039, 52.442780], 
  [13.867942, 52.875921], 
  [14.218131, 54.254951], // NW corner (Baltic coast, German border)
];

// Ray casting algorithm to check if a point is inside a polygon
const isPointInPolygon = (point: [number, number], polygon: number[][]): boolean => {
  const [x, y] = point;
  let inside = false;
  
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0], yi = polygon[i][1];
    const xj = polygon[j][0], yj = polygon[j][1];
    
    const intersect = ((yi > y) !== (yj > y)) &&
      (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
};

// Check if a point is within Poland's borders
const isPointInPoland = (lng: number, lat: number): boolean => {
  return isPointInPolygon([lng, lat], POLAND_POLYGON);
};

const MapComponent: React.FC<MapComponentProps> = ({
  onMapClick = () => {},
  source = null,
  destination = null,
  currentPosition = null,
  onBorderCrossing = () => {},
  route = [],
  droneTrace = [],
}) => {
  // Refs
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const [isMapReady, setIsMapReady] = useState(false);
  const [isOutsidePoland, setIsOutsidePoland] = useState(false);
  
  // Store markers in a ref to avoid recreating them on every render
  const markers = useRef<Record<MarkerType, mapboxgl.Marker | null>>({
    source: null,
    destination: null,
    currentPos: null
  });

  // Store initial map view state
  const initialViewState = useRef<{ center: [number, number]; zoom: number }>({
    center: [23.5, 53.0],  // Default center between Warsaw and Minsk
    zoom: 5
  });
  
  // Update marker position
  const updateMarker = useCallback((type: MarkerType, coordinates?: [number, number], color = '#000000') => {
    if (!map.current) return;
    
    // Remove existing marker if it exists
    if (markers.current[type]) {
      markers.current[type]?.remove();
      markers.current[type] = null;
    }
    
    if (!coordinates) return;
    
    // Create a container for marker and label
    const container = document.createElement('div');
    container.style.display = 'flex';
    container.style.flexDirection = 'column';
    container.style.alignItems = 'center';
    
    // Create the marker element
    const el = document.createElement('div');
    el.className = `marker ${type}`;
    
    // Set different sizes based on marker type
    const size = type === 'currentPos' ? '20px' : '16px';
    const borderWidth = type === 'currentPos' ? '3px' : '2px';
    
    el.style.width = size;
    el.style.height = size;
    el.style.backgroundColor = color;
    el.style.borderRadius = '50%';
    el.style.border = `${borderWidth} solid white`;
    el.style.boxShadow = '0 0 8px rgba(0,0,0,0.4)';
    
    // Add the marker to the container
    container.appendChild(el);
    
    // Add labels based on marker type
    if (type === 'currentPos') {
      const label = createLabel('GERAN');
      container.appendChild(label);
    } else if (type === 'source') {
      const label = createLabel('MOBILE LAUNCHER');
      container.appendChild(label);
    } else if (type === 'destination') {
      // Get location name from reverse geocoding in parent component
      if (destination) {
        const [lng, lat] = destination;
        const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?` +
          new URLSearchParams({
            access_token: MAPBOX_ACCESS_TOKEN || '',
            types: 'place,locality,neighborhood',
            limit: '1'
          });
        
        // Fetch location name
        fetch(url)
          .then(response => response.json())
          .then(data => {
            if (data.features && data.features[0]) {
              const label = createLabel(data.features[0].text.toUpperCase());
              container.appendChild(label);
              
              // Update the marker to include the label
              if (markers.current[type]) {
                markers.current[type]?.remove();
                markers.current[type] = new mapboxgl.Marker({
                  element: container,
                  anchor: 'bottom',
                  offset: [0, 20],
                  scale: 1.2
                })
                .setLngLat(coordinates)
                .addTo(map.current!);
              }
            }
          })
          .catch(error => console.error('Error fetching location name:', error));
      }
    }
    
    function createLabel(text: string) {
      const label = document.createElement('div');
      label.textContent = text;
      label.style.color = 'white';
      label.style.background = 'rgba(0, 0, 0, 0.7)';
      label.style.padding = '2px 6px';
      label.style.borderRadius = '4px';
      label.style.fontSize = '10px';
      label.style.fontWeight = 'bold';
      label.style.marginTop = '4px';
      return label;
    }
    
    // Add the marker to the map
    markers.current[type] = new mapboxgl.Marker({
      element: container,
      anchor: 'bottom',
      offset: [0, type === 'currentPos' ? 20 : 0], // Offset for the label
      scale: 1.2
    })
      .setLngLat(coordinates)
      .addTo(map.current);
  }, []);

  // Add sources and layers to the map
  const addMapSourcesAndLayers = useCallback((mapInstance: mapboxgl.Map) => {
    if (!mapInstance) return;
    
    // Add Poland border polygon
    if (!mapInstance.getSource('poland-border')) {
      mapInstance.addSource('poland-border', {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'Polygon',
            coordinates: [POLAND_POLYGON]
          }
        }
      });
      
      mapInstance.addLayer({
        id: 'poland-border',
        type: 'line',
        source: 'poland-border',
        layout: {
          'line-join': 'round',
          'line-cap': 'round'
        },
        paint: {
          'line-color': '#000000',
          'line-width': 3,
          'line-opacity': 0.8
        }
      });
    }
    
    // Add route source and layer
    if (!mapInstance.getSource('route')) {
      mapInstance.addSource('route', {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: []
          }
        }
      });
      
      mapInstance.addLayer({
        id: 'route',
        type: 'line',
        source: 'route',
        layout: {
          'line-join': 'round',
          'line-cap': 'round'
        },
        paint: {
          'line-color': '#3bb2d0',
          'line-width': 5,
          'line-dasharray': [2, 2],
          'line-opacity': 0.8
        }
      });
    }
    
    // Add drone trace source and layer
    if (!mapInstance.getSource('drone-trace')) {
      mapInstance.addSource('drone-trace', {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: []
          }
        }
      });
      
      mapInstance.addLayer({
        id: 'drone-trace',
        type: 'line',
        source: 'drone-trace',
        layout: {
          'line-join': 'round',
          'line-cap': 'round'
        },
        paint: {
          'line-color': '#ff0000',
          'line-width': 5,
          'line-opacity': 0.8
        }
      });
    }
  }, []);

  // Initialize map
  useEffect(() => {
    if (!mapContainer.current || map.current) return;

    try {
      const mapInstance = new mapboxgl.Map({
        container: mapContainer.current,
        style: MAPBOX_STYLE || 'mapbox://styles/mapbox/streets-v12',
        center: initialViewState.current.center,
        zoom: initialViewState.current.zoom,
        interactive: true,
        attributionControl: true,
        preserveDrawingBuffer: true,
        trackResize: true,
        renderWorldCopies: true,
        maxZoom: 18,
        minZoom: 2,
        pitch: 0,
        bearing: 0,
        antialias: true,
        fadeDuration: 0
      });

      map.current = mapInstance;

      const onMapLoad = () => {
        console.log('Map loaded successfully');
        setIsMapReady(true);
        addMapSourcesAndLayers(mapInstance);
        
        // Force a resize to ensure the map renders
        setTimeout(() => {
          try {
            mapInstance.resize();
          } catch (e) {
            console.warn('Error resizing map:', e);
          }
        }, 100);
      };

      mapInstance.on('error', (e) => {
        console.error('Map error:', e.error);
      });
      
      mapInstance.on('moveend', () => {
        initialViewState.current = {
          center: [mapInstance.getCenter().lng, mapInstance.getCenter().lat],
          zoom: mapInstance.getZoom()
        };
      });

      if (mapInstance.loaded()) {
        onMapLoad();
      } else {
        mapInstance.once('load', onMapLoad);
      }

      // Add navigation controls
      mapInstance.addControl(new mapboxgl.NavigationControl({
        showCompass: false,
        visualizePitch: false
      }), 'top-right');

      // Cleanup on unmount
      return () => {
        // Remove all markers
        (Object.keys(markers.current) as MarkerType[]).forEach(key => {
          const marker = markers.current[key];
          if (marker) {
            marker.remove();
            markers.current[key] = null;
          }
        });
        
        // Remove map instance
        if (mapInstance.getContainer()?.isConnected) {
          mapInstance.remove();
        }
        map.current = null;
      };
    } catch (error) {
      console.error('Error initializing map:', error);
    }
  }, [addMapSourcesAndLayers]);

  // Update source marker
  useEffect(() => {
    if (!isMapReady || !map.current) return;
    updateMarker('source', source || undefined, '#4CAF50');
  }, [source, isMapReady, updateMarker]);

  // Update destination marker
  useEffect(() => {
    if (!isMapReady || !map.current) return;
    updateMarker('destination', destination || undefined, '#F44336');
  }, [destination, isMapReady, updateMarker]);

  // Update current position marker and drone trace
  useEffect(() => {
    if (!isMapReady || !map.current) return;
    
    // Update drone marker with different icon when near destination
    let markerColor = '#2196F3';
    if (currentPosition && destination) {
      const distanceToDestination = Math.sqrt(
        Math.pow(currentPosition[0] - destination[0], 2) + 
        Math.pow(currentPosition[1] - destination[1], 2)
      );
      
      // Change color when within 1 degree of destination
      if (distanceToDestination < 1) {
        markerColor = '#FFC107'; // Yellow when approaching destination
      }
    }
    
    updateMarker('currentPos', currentPosition || undefined, markerColor);
    
    // Update map center to follow current position
    if (currentPosition && map.current) {
      map.current.flyTo({
        center: currentPosition,
        essential: true
      });
    }
  }, [currentPosition, destination, isMapReady, updateMarker]);
  
  // Update route and drone trace when they change
  useEffect(() => {
    if (!isMapReady || !map.current) return;
    
    // Update route line
    const routeSource = map.current.getSource('route') as mapboxgl.GeoJSONSource;
    if (routeSource && source && destination) {
      routeSource.setData({
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: [source, destination]
        }
      });
    }
    
    // Update drone trace
    const traceSource = map.current.getSource('drone-trace') as mapboxgl.GeoJSONSource;
    if (traceSource) {
      traceSource.setData({
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: droneTrace.length > 0 ? droneTrace : []
        }
      });
    }
  }, [isMapReady, source, destination, droneTrace]);

  // Debug: Check if map container is in DOM and has size
  useEffect(() => {
    if (mapContainer.current) {
      const checkContainer = () => {
        const rect = mapContainer.current?.getBoundingClientRect();
        console.log('Map container dimensions:', rect);
        if (rect && (rect.width === 0 || rect.height === 0)) {
          console.warn('Map container has zero size!');
        }
      };

      // Check immediately and after a delay
      checkContainer();
      const timer = setTimeout(checkContainer, 1000);
      return () => clearTimeout(timer);
    }
  }, []);

  // Add click handler for map clicks
  useEffect(() => {
    const mapInstance = map.current;
    if (!mapInstance) return;

    const handleClick: MapClickHandler = (e) => {
      onMapClick([e.lngLat.lng, e.lngLat.lat]);
    };

    mapInstance.on('click', handleClick);
    return () => {
      mapInstance.off('click', handleClick);
    };
  }, [onMapClick]);

  // Add border crossing detection
  useEffect(() => {
    if (!currentPosition) return;

    const [lng, lat] = currentPosition;
    const outside = !isPointInPoland(lng, lat);
    const mapInstance = map.current;

    if (outside !== isOutsidePoland) {
      setIsOutsidePoland(outside);
      onBorderCrossing(outside);
      
      // Add a visual indicator if outside Poland
      if (mapInstance) {
        // Add your border crossing visualization here
      }
    }
  }, [currentPosition, isOutsidePoland, onBorderCrossing]);

  return (
    <div
      ref={mapContainer}
      style={{
        width: '100%',
        height: '100%',
        minHeight: '400px',
        position: 'relative',
        overflow: 'hidden'
      }}
    />
  );
};

export default MapComponent;
