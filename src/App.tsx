import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import { Box, AppBar, Toolbar, Typography, Drawer, List, ListItem, ListItemIcon, ListItemText, TextField, Button, Paper, Divider } from '@mui/material';
import MapIcon from '@mui/icons-material/Map';
import FlightTakeoffIcon from '@mui/icons-material/FlightTakeoff';
import FlightLandIcon from '@mui/icons-material/FlightLand';
import SpeedIcon from '@mui/icons-material/Speed';
import MapComponent from './components/MapComponent';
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
  const [speed, setSpeed] = useState<number>(200); // km/h
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0);
  const [clickMode, setClickMode] = useState<'source' | 'destination' | null>(null);
  const [distance, setDistance] = useState<number>(0);
  const [timeRemaining, setTimeRemaining] = useState<string>('--:--');
  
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
  const handleMapClick = useCallback((lngLat: [number, number]) => {
    const currentClickMode = clickModeRef.current;
    
    if (currentClickMode === 'source') {
      setSource(lngLat);
      setClickMode(null);
      document.body.style.cursor = 'default';
    } else if (currentClickMode === 'destination') {
      setDestination(lngLat);
      setClickMode(null);
      document.body.style.cursor = 'default';
    }
  }, []);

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

  // Simulate drone movement
  useEffect(() => {
    if (!isSimulating || !source || !destination) return;
    
    const totalDistance = calculateDistance(source, destination);
    if (totalDistance === 0) return;
    
    const startTime = Date.now();
    // Calculate total time in milliseconds based on distance (km) and speed (km/h)
    const totalTimeMs = (totalDistance / speed) * 3600000;
    
    let animationFrameId: number;
    
    const animate = () => {
      const elapsed = Date.now() - startTime;
      const newProgress = Math.min(elapsed / totalTimeMs, 1);
      
      // Calculate current position
      if (newProgress < 1) {
        const [startLng, startLat] = source;
        const [endLng, endLat] = destination;
        
        const currentLng = startLng + (endLng - startLng) * newProgress;
        const currentLat = startLat + (endLat - startLat) * newProgress;
        
        // Update progress and position in a single state update
        setProgress(newProgress * 100);
        setCurrentPosition([currentLng, currentLat]);
        
        // Calculate remaining time based on remaining distance and speed
        const remainingDistance = totalDistance * (1 - newProgress);
        const remainingTime = (remainingDistance / speed) * 3600; // in seconds
        const minutes = Math.max(0, Math.floor(remainingTime / 60));
        const seconds = Math.max(0, Math.floor(remainingTime % 60));
        setTimeRemaining(`${minutes}:${seconds < 10 ? '0' : ''}${seconds}`);
        
        // Continue animation
        animationFrameId = requestAnimationFrame(animate);
      } else {
        // Simulation complete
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

  // Start/stop simulation
  const toggleSimulation = useCallback(() => {
    if (!source || !destination) return;
    
    if (isSimulating) {
      setIsSimulating(false);
    } else {
      setCurrentPosition(source);
      setProgress(0);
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
              
              <Box sx={{ display: 'flex', gap: 1, mt: 2 }}>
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
            </Paper>

            <Paper elevation={2} sx={{ p: 2 }}>
              <Typography variant="subtitle2" color="textSecondary" gutterBottom>
                Drone Speed
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <SpeedIcon color="action" />
                <Box sx={{ flexGrow: 1 }}>
                  <input
                    type="range"
                    min="100"
                    max="3000"
                    step="50"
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
            </Paper>
          </Box>
        </Drawer>

        {/* Main Content */}
        <Box component="main" sx={{ flexGrow: 1, p: 0, overflow: 'hidden' }}>
          <Toolbar /> {/* This pushes the content below the app bar */}
          <Box sx={{ height: 'calc(100vh - 64px)', position: 'relative' }}>
            <MapComponent 
              onMapClick={handleMapClick} 
              source={source}
              destination={destination}
              currentPosition={currentPosition}
            />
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
