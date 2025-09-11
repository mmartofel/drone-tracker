import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import { Box, AppBar, Toolbar, Typography, Drawer, List, ListItem, ListItemIcon, ListItemText, TextField, Button, Paper, Divider } from '@mui/material';
import MapIcon from '@mui/icons-material/Map';
import FlightTakeoffIcon from '@mui/icons-material/FlightTakeoff';
import FlightLandIcon from '@mui/icons-material/FlightLand';
import SpeedIcon from '@mui/icons-material/Speed';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import MapComponent from './components/MapComponent';
import ErrorBoundary from './components/ErrorBoundary';
import './App.css';

const DRAWER_WIDTH = 320;

const theme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#3f51b5',
    },
    secondary: {
      main: '#f50057',
    },
  },
});

interface Coordinates {
  lat: number;
  lng: number;
}

const App: React.FC = () => {
  // State management with proper types
  const [source, setSource] = useState<[number, number] | null>(null);
  const [destination, setDestination] = useState<[number, number] | null>(null);
  const [currentPosition, setCurrentPosition] = useState<[number, number] | null>(null);
  const [speed, setSpeed] = useState<number>(1000); // km/h, default to 1000 km/h
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0);
  const [clickMode, setClickMode] = useState<'source' | 'destination' | null>(null);
  const [distance, setDistance] = useState<number>(0);
  const [timeRemaining, setTimeRemaining] = useState<string>('--:--');
  const [isOutsidePoland, setIsOutsidePoland] = useState<boolean>(false);
  const [droneTrace, setDroneTrace] = useState<[number, number][]>([]);
  
  // Use ref to track click mode without causing re-renders
  const clickModeRef = useRef<'source' | 'destination' | null>(null);

  // Synchronize ref with state
  useEffect(() => {
    clickModeRef.current = clickMode;
  }, [clickMode]);

  // Calculate distance between two coordinates in kilometers (Haversine formula)
  const calculateDistance = useCallback((coord1: [number, number], coord2: [number, number]): number => {
    const [lng1, lat1] = coord1;
    const [lng2, lat2] = coord2;
    
    const R = 6371; // Earth's radius in km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = 
      Math.sin(dLat/2) * Math.sin(dLat/2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
      Math.sin(dLng/2) * Math.sin(dLng/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
  }, []);

  // Handle map click with ref to avoid dependency on clickMode
  const [destinationError, setDestinationError] = useState<string | null>(null);

  const handleMapClick = useCallback((lngLat: [number, number]) => {
    if (!isSimulating) {
      const currentClickMode = clickModeRef.current;
      
      // Only validate for destination clicks
      if (currentClickMode === 'destination') {
        const [lng, lat] = lngLat;
        const isInPoland = lng >= 14.14 && lng <= 24.15 && lat >= 49.0 && lat <= 54.83;
        
        if (!isInPoland) {
          setDestinationError('Destination must be within Poland borders');
          setTimeout(() => setDestinationError(null), 3000); // Clear error after 3 seconds
          setClickMode(null);
          document.body.style.cursor = 'default';
          return;
        }
        setDestinationError(null);
      }
      
      // Proceed with setting the point if validation passes or it's not a destination
      if (currentClickMode === 'source') {
        setSource(lngLat);
      } else if (currentClickMode === 'destination') {
        setDestination(lngLat);
      }
      
      setClickMode(null);
      document.body.style.cursor = 'default';
    }
  }, [isSimulating]);

  // Update cursor when click mode changes
  useEffect(() => {
    if (clickMode) {
      document.body.style.cursor = 'crosshair';
    } else {
      document.body.style.cursor = 'default';
    }
    
    return () => {
      document.body.style.cursor = 'default';
    };
  }, [clickMode]);

  // Update distance when source or destination changes
  useEffect(() => {
    if (source && destination) {
      const dist = calculateDistance(source, destination);
      setDistance(parseFloat(dist.toFixed(2)));
    } else {
      setDistance(0);
    }
  }, [source, destination, calculateDistance]);

  // Generate multiple control points for zigzag path
  const generateZigZagPoints = (start: [number, number], end: [number, number], segments: number): [number, number][] => {
    const [startLng, startLat] = start;
    const [endLng, endLat] = end;
    
    // Calculate the angle of the main path
    const angle = Math.atan2(endLat - startLat, endLng - startLng);
    const perpendicular = angle + Math.PI / 2;
    
    // Calculate total distance for scaling the zigzag
    const distance = Math.sqrt(
      Math.pow(endLng - startLng, 2) + 
      Math.pow(endLat - startLat, 2)
    );
    
    // Calculate base offset as 700% of the total distance for extreme testing
    const baseOffsetKm = distance * 7;
    
    // Generate control points
    const points: [number, number][] = [];
    const segmentLength = 1 / segments;
    
    // Initialize random direction
    let currentDirection = Math.random() > 0.5 ? 1 : -1;
    
    for (let i = 1; i < segments; i++) {
      const t = i * segmentLength;
      const lng = startLng + (endLng - startLng) * t;
      const lat = startLat + (endLat - startLat) * t;
      
      // Randomly change direction with some probability
      if (Math.random() > 0.7) {
        currentDirection *= -1; // Reverse direction
      }
      
      // Add some randomness to the direction
      const randomDirection = currentDirection * (0.8 + Math.random() * 0.4);
      
      // Vary the turn intensity
      const turnIntensity = 0.8 + Math.random() * 0.4; // 0.8 to 1.2
      const turnRandomness = 0.8 + Math.random() * 0.4; // 0.8 to 1.2
      
      // Calculate offset with more randomness
      const offset = (baseOffsetKm * turnIntensity * (0.8 + Math.random() * 0.4)) / 111.32 * randomDirection;
      
      // Calculate perpendicular offset
      const offsetLng = lng + Math.cos(perpendicular) * offset;
      const offsetLat = lat + Math.sin(perpendicular) * offset;
      
      points.push([offsetLng, offsetLat]);
    }
    
    return points;
  };

  // Simulate drone movement with zigzag path
  useEffect(() => {
    if (!isSimulating || !source || !destination) return;
    
    const totalDistance = calculateDistance(source, destination);
    if (totalDistance === 0) return;
    
    const startTime = Date.now();
    const totalTimeMs = (totalDistance / speed) * 3600000;
    
    // Generate more segments for more frequent turns
    // Increased the maximum segments to 15 and reduced the distance per segment
    const segments = Math.min(15, Math.max(8, Math.floor(totalDistance * 1.5)));
    const zigzagPoints = generateZigZagPoints(source, destination, segments);
    
    // Add start and end points
    const allPoints = [source, ...zigzagPoints, destination];
    
    let animationFrameId: number;
    
    // Catmull-Rom spline interpolation for smooth path through control points
    const catmullRom = (t: number, p0: number, p1: number, p2: number, p3: number): number => {
      const t2 = t * t;
      const t3 = t2 * t;
      return 0.5 * (
        (2 * p1) + 
        (-p0 + p2) * t + 
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + 
        (-p0 + 3 * p1 - 3 * p2 + p3) * t3
      );
    };
    
    const animate = () => {
      const elapsed = Date.now() - startTime;
      const newProgress = Math.min(elapsed / totalTimeMs, 1);
      
      if (newProgress < 1) {
        // Calculate position along the path
        const totalPoints = allPoints.length;
        const segmentLength = 1 / (totalPoints - 1);
        const segment = Math.min(
          Math.floor(newProgress / segmentLength),
          totalPoints - 2
        );
        
        const t = (newProgress - segment * segmentLength) / segmentLength;
        
        // Get the four points needed for Catmull-Rom spline
        const p0 = allPoints[Math.max(0, segment - 1)];
        const p1 = allPoints[segment];
        const p2 = allPoints[Math.min(segment + 1, totalPoints - 1)];
        const p3 = allPoints[Math.min(segment + 2, totalPoints - 1)];
        
        // Calculate position using Catmull-Rom spline
        const currentLng = catmullRom(t, p0[0], p1[0], p2[0], p3[0]);
        const currentLat = catmullRom(t, p0[1], p1[1], p2[1], p3[1]);
        
        setProgress(newProgress * 100);
        setCurrentPosition([currentLng, currentLat]);
        
        // Calculate remaining time
        const remainingDistance = totalDistance * (1 - newProgress);
        const remainingTime = (remainingDistance / speed) * 3600;
        const minutes = Math.max(0, Math.floor(remainingTime / 60));
        const seconds = Math.max(0, Math.floor(remainingTime % 60));
        setTimeRemaining(`${minutes}:${seconds < 10 ? '0' : ''}${seconds}`);
        
        animationFrameId = requestAnimationFrame(animate);
      } else {
        // Ensure we end exactly at the destination
        setProgress(100);
        setCurrentPosition(destination);
        setTimeRemaining('00:00');
        setIsSimulating(false);
      }
    };
    
    // Start animation
    animationFrameId = requestAnimationFrame(animate);
    
    // Cleanup
    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [isSimulating, source, destination, speed, calculateDistance]);

  // Update drone position during simulation
  useEffect(() => {
    if (!isSimulating || !currentPosition) return;
    
    // Add current position to drone trace
    setDroneTrace(prevTrace => {
      // Only add new point if it's different from the last position
      if (prevTrace.length === 0 || 
          prevTrace[prevTrace.length - 1][0] !== currentPosition[0] || 
          prevTrace[prevTrace.length - 1][1] !== currentPosition[1]) {
        return [...prevTrace, currentPosition];
      }
      return prevTrace;
    });
  }, [currentPosition, isSimulating]);

  // Start/stop simulation
  const toggleSimulation = useCallback(() => {
    if (!source || !destination) return;
    
    if (isSimulating) {
      setIsSimulating(false);
    } else {
      setCurrentPosition(source);
      setProgress(0);
      setDroneTrace([source]); // Initialize drone trace with starting position
      setIsSimulating(true);
    }
  }, [isSimulating, source, destination]);

  // Reset the simulation
  const resetSimulation = useCallback(() => {
    setIsSimulating(false);
    setCurrentPosition(null);
    setSource(null);
    setDestination(null);
    setProgress(0);
    setDroneTrace([]);
    setTimeRemaining('--:--');
    setClickMode(null);
  }, []);

  // Set click mode with memoization
  const setClickModeSource = useCallback(() => {
    setClickMode('source');
  }, []);

  const setClickModeDestination = useCallback(() => {
    setClickMode('destination');
  }, []);

  // Format coordinates for display
  const formatCoordinates = useCallback((coords: [number, number] | null): string => {
    if (!coords) return 'Not set';
    const [lng, lat] = coords;
    return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
  }, []);

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box sx={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
        {/* App Bar */}
        <AppBar position="fixed" sx={{ zIndex: (theme) => theme.zIndex.drawer + 1 }}>
          <Toolbar>
            <MapIcon sx={{ mr: 2 }} />
            <Typography variant="h6" noWrap component="div">
              Drone Tracker
            </Typography>
          </Toolbar>
        </AppBar>

        {/* Sidebar */}
        <Drawer
          variant="permanent"
          sx={{
            width: DRAWER_WIDTH,
            flexShrink: 0,
            [`& .MuiDrawer-paper`]: { width: DRAWER_WIDTH, boxSizing: 'border-box' },
          }}
        >
          <Toolbar /> {/* This pushes the content below the app bar */}
          <Box sx={{ overflow: 'auto', p: 2, height: '100%' }}>
            <Typography variant="h6" gutterBottom>
              Drone Controls
            </Typography>
            
            <Paper elevation={2} sx={{ p: 2, mb: 3 }}>
              <Typography variant="subtitle2" color="textSecondary" gutterBottom>
                Source Location
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                <FlightTakeoffIcon color={clickMode === 'source' ? 'primary' : 'action'} sx={{ mr: 1 }} />
                <Typography variant="body1" sx={{ flexGrow: 1, fontFamily: 'monospace' }}>
                  {formatCoordinates(source)}
                </Typography>
                <Button 
                  variant={clickMode === 'source' ? 'contained' : 'outlined'}
                  size="small"
                  onClick={setClickModeSource}
                  disabled={isSimulating}
                >
                  {source ? 'Change' : 'Set'}
                </Button>
              </Box>

              <Divider sx={{ my: 2 }} />

              <Typography variant="subtitle2" color="textSecondary" gutterBottom>
                Destination
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <FlightLandIcon color={clickMode === 'destination' ? 'primary' : 'action'} sx={{ mr: 1 }} />
                <Typography variant="body1" sx={{ flexGrow: 1, fontFamily: 'monospace' }}>
                  {formatCoordinates(destination)}
                </Typography>
                <Button 
                  variant={clickMode === 'destination' ? 'contained' : 'outlined'}
                  size="small"
                  onClick={setClickModeDestination}
                  disabled={isSimulating || !source}
                >
                  {destination ? 'Change' : 'Set'}
                </Button>
              </Box>
            </Paper>

            <Paper elevation={2} sx={{ p: 2, mb: 3 }}>
              <Typography variant="subtitle2" color="textSecondary" gutterBottom>
                Flight Information
              </Typography>
              
              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                <Typography variant="body2">Distance:</Typography>
                <Typography variant="body2" fontWeight="bold">
                  {distance.toFixed(2)} km
                </Typography>
              </Box>
              
              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                <Typography variant="body2">Flight Duration:</Typography>
                <Typography variant="body2" fontWeight="bold">
                  {source && destination ? 
                    (() => {
                      const hours = Math.floor(distance / speed);
                      const minutes = Math.round(((distance / speed) % 1) * 60);
                      return `${hours > 0 ? `${hours}h ` : ''}${minutes}m`;
                    })() : 
                    '--:--'}
                </Typography>
              </Box>
              
              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 2 }}>
                <Typography variant="body2">Time Remaining:</Typography>
                <Typography variant="body2" fontWeight="bold">
                  {timeRemaining}
                </Typography>
              </Box>
              
              <Box sx={{ mb: 2 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                  <Typography variant="caption" color="textSecondary">
                    Progress: {progress.toFixed(1)}%
                  </Typography>
                </Box>
                <Box sx={{ width: '100%', height: 8, bgcolor: 'grey.200', borderRadius: 4, overflow: 'hidden' }}>
                  <Box 
                    sx={{
                      height: '100%',
                      bgcolor: 'primary.main',
                      width: `${progress}%`,
                      transition: 'width 0.1s linear',
                    }}
                  />
                </Box>
              </Box>
              
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, mt: 2 }}>
                <Box sx={{ display: 'flex', gap: 1 }}>
                  <Button
                    variant="contained"
                    color="primary"
                    fullWidth
                    onClick={toggleSimulation}
                    disabled={!source || !destination || (isSimulating && !currentPosition)}
                    startIcon={isSimulating ? <SpeedIcon /> : <FlightTakeoffIcon />}
                  >
                    {isSimulating ? 'Stop' : 'Start'}
                  </Button>
                  
                  <Button
                    variant="outlined"
                    color="secondary"
                    onClick={resetSimulation}
                    disabled={!source && !destination && !currentPosition}
                  >
                    Reset
                  </Button>
                </Box>
                
                {destinationError && (
                  <Box 
                    sx={{ 
                      mt: 1, 
                      p: 1, 
                      bgcolor: 'error.light', 
                      color: 'error.contrastText',
                      borderRadius: 1,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1,
                      fontSize: '0.85rem'
                    }}
                  >
                    <ErrorOutlineIcon fontSize="small" />
                    <span>{destinationError}</span>
                  </Box>
                )}
              </Box>
            </Paper>

            <Paper elevation={2} sx={{ p: 2 }}>
              <Typography variant="subtitle2" color="textSecondary" gutterBottom>
                Drone Speed
              </Typography>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <SpeedIcon color="action" />
                  <Box sx={{ flexGrow: 1 }}>
                    <input
                      type="range"
                      min="100"
                      max="10000"
                      step="100"
                      value={speed}
                      onChange={(e) => setSpeed(Number(e.target.value))}
                      disabled={isSimulating}
                      style={{ width: '100%' }}
                    />
                  </Box>
                  <Typography variant="body2" sx={{ minWidth: 50, textAlign: 'right' }}>
                    {speed} km/h
                  </Typography>
                </Box>
                
                {/* Airspace Status */}
                {currentPosition && (
                  <Box sx={{ 
                    display: 'flex', 
                    justifyContent: 'space-between', 
                    alignItems: 'center',
                    fontSize: '0.75rem',
                    color: 'text.secondary',
                    mt: 1,
                    px: 1
                  }}>
                    <span>Airspace Status:</span>
                    <Box sx={{ 
                      display: 'inline-flex', 
                      alignItems: 'center',
                      px: 1,
                      py: 0.5,
                      borderRadius: 1,
                      bgcolor: isOutsidePoland ? 'error.light' : 'success.light',
                      color: isOutsidePoland ? 'error.contrastText' : 'success.contrastText',
                      fontWeight: 'medium',
                      fontSize: '0.7rem',
                      lineHeight: 1
                    }}>
                      {isOutsidePoland ? 'Outside Poland' : 'Inside Poland'}
                      <Box component="span" sx={{ ml: 0.5, fontSize: '0.6rem', opacity: 0.8 }}>
                        ({currentPosition[1].toFixed(4)}, {currentPosition[0].toFixed(4)})
                      </Box>
                    </Box>
                  </Box>
                )}
                
                {/* Border Crossing Alert */}
                {isOutsidePoland && (
                  <Box 
                    sx={{ 
                      p: 1.5, 
                      bgcolor: 'error.dark',
                      color: 'white',
                      borderRadius: 1,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1,
                      animation: 'pulse 1.5s infinite',
                      '@keyframes pulse': {
                        '0%': { boxShadow: '0 0 0 0 rgba(211, 47, 47, 0.7)' },
                        '70%': { boxShadow: '0 0 0 10px rgba(211, 47, 47, 0)' },
                        '100%': { boxShadow: '0 0 0 0 rgba(211, 47, 47, 0)' },
                      }
                    }}
                  >
                    <svg 
                      width="20" 
                      height="20" 
                      viewBox="0 0 24 24" 
                      fill="currentColor"
                      style={{ flexShrink: 0 }}
                    >
                      <path d="M12 2L1 21h22L12 2zm0 4l7.5 13h-15L12 6zm-1 4v4h2v-4h-2zm0 6v2h2v-2h-2z"/>
                    </svg>
                    <Typography variant="body2" sx={{ fontWeight: 'bold', fontSize: '0.875rem' }}>
                      RED ALERT: Drone approaching Polish airspace !!!
                    </Typography>
                  </Box>
                )}
              </Box>
            </Paper>
          </Box>
        </Drawer>

        {/* Main Content */}
        <Box component="main" sx={{ flexGrow: 1, p: 0, overflow: 'hidden' }}>
          <Toolbar /> {/* This pushes the content below the app bar */}
          <Box sx={{ height: 'calc(100vh - 64px)', position: 'relative' }}>
            <ErrorBoundary>
              <MapComponent 
                onMapClick={handleMapClick} 
                source={source}
                destination={destination}
                currentPosition={currentPosition}
                onBorderCrossing={(isOutside) => setIsOutsidePoland(isOutside)}
                droneTrace={droneTrace}
              />
            </ErrorBoundary>
            {clickMode && (
              <Box 
                sx={{
                  position: 'absolute',
                  top: 16,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  bgcolor: 'rgba(0, 0, 0, 0.7)',
                  color: 'white',
                  px: 3,
                  py: 1,
                  borderRadius: 1,
                  zIndex: 1000,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1
                }}
              >
                <FlightTakeoffIcon fontSize="small" />
                <Typography variant="body2">
                  Click on the map to set {clickMode === 'source' ? 'source' : 'destination'} point
                </Typography>
              </Box>
            )}
          </Box>
        </Box>
      </Box>
    </ThemeProvider>
  );
};

export default App;
