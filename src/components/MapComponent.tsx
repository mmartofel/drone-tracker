import React, { useRef, useEffect, useState } from 'react';
import { isEqual } from 'lodash';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { MAPBOX_ACCESS_TOKEN } from '../config/mapbox';

// Set the access token
mapboxgl.accessToken = MAPBOX_ACCESS_TOKEN;

interface MapComponentProps {
  onMapClick: (lngLat: [number, number]) => void;
  source?: [number, number] | null;
  destination?: [number, number] | null;
  currentPosition?: [number, number] | null;
}

const MapComponent: React.FC<MapComponentProps> = ({
  onMapClick,
  source,
  destination,
  currentPosition,
}) => {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const markers = useRef<{
    [key: string]: mapboxgl.Marker | undefined;
    currentPos?: mapboxgl.Marker;
    source?: mapboxgl.Marker;
    destination?: mapboxgl.Marker;
  }>({});
  
  const lastPosition = useRef<[number, number] | null>(null);
  const [isMapReady, setIsMapReady] = useState(false);

  // Initialize map
  useEffect(() => {
    if (!mapContainer.current || map.current) return;

    console.log('Initializing map...');
    
    try {
      const mapInstance = new mapboxgl.Map({
        container: mapContainer.current,
        style: 'mapbox://styles/mapbox/streets-v11',
        center: [21.0122, 52.2297],
        zoom: 9,
        accessToken: MAPBOX_ACCESS_TOKEN,
        preserveDrawingBuffer: true,
        trackResize: true,
        antialias: true,
        interactive: true,
        failIfMajorPerformanceCaveat: false,
        attributionControl: false,
        dragRotate: false,
        touchPitch: false,
        renderWorldCopies: false
      });

      // Disable map rotation
      mapInstance.dragRotate.disable();
      mapInstance.touchZoomRotate.disableRotation();

      // Handle map load
      mapInstance.once('load', () => {
        console.log('Map loaded successfully');
        map.current = mapInstance;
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

  // Track the drone's flight path
  const flightPath = useRef<[number, number][]>([]);

  // Initialize route sources and layers once
  useEffect(() => {
    if (!map.current || !isMapReady) return;

    // Add initial sources and layers if they don't exist
    if (!map.current.getSource('route')) {
      // Planned route (direct line from source to destination)
      map.current.addSource('route', {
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

      // Drone's actual flight path trace
      map.current.addSource('flight-path', {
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
    }

    if (!map.current.getSource('remaining-route')) {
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
    }

    // Cleanup
    return () => {
      if (map.current) {
        if (map.current.getLayer('route')) map.current.removeLayer('route');
        if (map.current.getSource('route')) map.current.removeSource('route');
        if (map.current.getLayer('remaining-route')) map.current.removeLayer('remaining-route');
        if (map.current.getSource('remaining-route')) map.current.removeSource('remaining-route');
        if (map.current.getLayer('flight-path')) map.current.removeLayer('flight-path');
        if (map.current.getSource('flight-path')) map.current.removeSource('flight-path');
      }
    };
  }, [isMapReady]);

  // Create a marker for the source
  const createMarker = (id: string, color: string, size: number, coordinates: [number, number]) => {
    if (!map.current) return;
    
    // Remove existing marker if it exists
    if (markers.current[id]) {
      markers.current[id]?.remove();
    }
    
    const el = document.createElement('div');
    el.className = `marker ${id}-marker`;
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    el.style.backgroundColor = color;
    el.style.borderRadius = '50%';
    el.style.border = '2px solid white';
    el.style.boxShadow = '0 0 10px rgba(0,0,0,0.2)';
    
    // Ensure coordinates are in the correct format [lng, lat]
    const [lng, lat] = coordinates;
    const position = new mapboxgl.LngLat(lng, lat);
    
    markers.current[id] = new mapboxgl.Marker(el)
      .setLngLat(position)
      .addTo(map.current);
  };

  // Update markers and routes
  useEffect(() => {
    if (!map.current || !isMapReady) return;
    
    // Reset flight path when source changes
    if (source && (!flightPath.current.length || !isEqual(flightPath.current[0], source))) {
      flightPath.current = [];
      const flightPathSource = map.current.getSource('flight-path') as mapboxgl.GeoJSONSource;
      if (flightPathSource) {
        flightPathSource.setData({
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: [],
          },
        });
      }
    }

    // Update source marker
    if (source) {
      createMarker('source', '#3F51B5', 24, source);
    } else if (markers.current.source) {
      markers.current.source.remove();
      delete markers.current.source;
    }

    // Update destination marker
    if (destination) {
      if (markers.current.destination) {
        markers.current.destination.setLngLat(destination);
      } else {
        const el = document.createElement('div');
        el.className = 'marker destination-marker';
        el.style.width = '24px';
        el.style.height = '24px';
        el.style.borderRadius = '50%';
        el.style.backgroundColor = '#F44336';
        el.style.border = '2px solid white';
        el.style.boxShadow = '0 0 10px rgba(0,0,0,0.3)';

        markers.current.destination = new mapboxgl.Marker({ element: el })
          .setLngLat(destination)
          .addTo(map.current);
      }
    } else if (markers.current.destination) {
      markers.current.destination.remove();
      delete markers.current.destination;
    }

    // Update current position marker and route
    if (currentPosition) {
      // Current position marker (drone)
      if (currentPosition && Array.isArray(currentPosition) && currentPosition.length === 2) {
        const [lng, lat] = currentPosition;
        const position = new mapboxgl.LngLat(lng, lat);
        
        // Create marker if it doesn't exist
        if (!markers.current.currentPos) {
          const el = document.createElement('div');
          el.className = 'drone-marker';
          el.style.width = '24px';
          el.style.height = '24px';
          el.innerHTML = `
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M22 16.21v-1.895L14 8V4a2 2 0 0 0-1.85-1.995L12 2a2 2 0 0 0-2 2v2.5L3.5 8v2.369l4.213 1.257L4 14v2l5-2v3.5l-2 2v1l3.5-1 3.5 1v-1l-2-2V14l5.5-2.5v-.5h-.5l-2-1h3.5l2 1v.5l5.5 2.5v-2l-3.713-2.374L20.5 10.37V8L14 6.5V4h-2v4.21l8 6.158V16.21z" fill="#FFC107" stroke="#333" stroke-width="0.5"/>
            </svg>
          `;
          
          markers.current.currentPos = new mapboxgl.Marker({
            element: el,
            anchor: 'center',
            offset: [0, 0],
            rotation: 0,
            rotationAlignment: 'map',
            pitchAlignment: 'auto'
          }).setLngLat(position)
            .addTo(map.current!);
        } else {
          // Update existing marker position
          markers.current.currentPos.setLngLat(position);
          
          // Update rotation based on movement direction if we have a previous position
          if (lastPosition.current) {
            const [prevLng, prevLat] = lastPosition.current;
            const angle = Math.atan2(lng - prevLng, lat - prevLat) * 180 / Math.PI + 45;
            const markerElement = markers.current.currentPos.getElement();
            if (markerElement) {
              markerElement.style.transform = `rotate(${angle}deg)`;
            }
          }
        }
        
        // Store current position for next frame
        lastPosition.current = [lng, lat];
      }

      // Update route if we have source and destination
      if (source && destination) {
        // Update the route data without recreating sources and layers
        const routeSource = map.current.getSource('route') as mapboxgl.GeoJSONSource;
        const remainingRouteSource = map.current.getSource('remaining-route') as mapboxgl.GeoJSONSource;
        
        if (routeSource && remainingRouteSource) {
          // Update the planned route (dashed line)
          routeSource.setData({
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [source, destination],
            },
          });
          
          // Update the flight path trace
          if (!flightPath.current.length || !isEqual(flightPath.current[flightPath.current.length - 1], currentPosition)) {
            flightPath.current.push([...currentPosition]);
            
            const flightPathSource = map.current.getSource('flight-path') as mapboxgl.GeoJSONSource;
            if (flightPathSource) {
              flightPathSource.setData({
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: flightPath.current,
                },
              });
            }
          }
          
          // Update the remaining path (dashed line)
          remainingRouteSource.setData({
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [currentPosition, destination],
            },
          });
          
          // Update plane rotation based on direction
          if (markers.current.currentPos) {
            const [prevLng, prevLat] = markers.current.currentPos.getLngLat().toArray();
            const [newLng, newLat] = currentPosition;
            const angle = Math.atan2(newLng - prevLng, newLat - prevLat) * 180 / Math.PI + 45; // +45 to match the plane SVG rotation
            const markerElement = markers.current.currentPos.getElement();
            if (markerElement) {
              markerElement.style.transform = `rotate(${angle}deg)`;
            }
          }
        }
      }
    } else if (markers.current.currentPos) {
      if (markers.current.currentPos) {
        markers.current.currentPos.remove();
        delete markers.current.currentPos;
      }
      
      // If we have source and destination but no current position, draw direct route
      if (source && destination) {
        const routeSource = map.current.getSource('route') as mapboxgl.GeoJSONSource;
        const remainingRouteSource = map.current.getSource('remaining-route') as mapboxgl.GeoJSONSource;
        
        if (routeSource && remainingRouteSource) {
          // Update the route data
          routeSource.setData({
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [source, destination],
            },
          });
          
          // Clear the remaining route
          remainingRouteSource.setData({
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [],
            },
          });
        }
      }
    }
  }, [source, destination, currentPosition, isMapReady]);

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
    >
      {!isMapReady && (
        <div style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#f5f5f5',
          color: '#666',
          fontSize: '16px',
          fontFamily: 'Arial, sans-serif',
          zIndex: 1
        }}>
          Loading map...
        </div>
      )}
    </div>
  );
};

export default MapComponent;
