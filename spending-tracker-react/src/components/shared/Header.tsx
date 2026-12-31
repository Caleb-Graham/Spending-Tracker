import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../utils/auth';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { 
  AppBar, 
  Toolbar, 
  Avatar, 
  IconButton, 
  Menu, 
  MenuItem,
  MenuList,
  Popper,
  ClickAwayListener,
  Paper,
  Box,
  Typography,
  Tabs,
  Tab,
  ListItemIcon,
  ListItemText,
  Divider
} from '@mui/material';
import { 
  ExpandMore, ReceiptLong, Calculate,
  DarkMode as DarkModeIcon, 
  LightMode as LightModeIcon,
  Settings as SettingsIcon,
  Logout as LogoutIcon
} from '@mui/icons-material';
import { useThemeMode } from '../../context/ThemeContext';
import './Header.css';

const Header: React.FC = () => {
  const { user, isAuthenticated, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [tools, setTools] = useState<HTMLElement | null>(null);
  const [focusMenu, setFocusMenu] = useState(false);
  const closeTimer = useRef<number | undefined>(undefined);
  const keepToolsOpen = () => window.clearTimeout(closeTimer.current);
  const closeTools = () => {
    keepToolsOpen();
    setTools(null);
    setFocusMenu(false);
  };
  const leaveTools = () => {
    if (!focusMenu) closeTimer.current = window.setTimeout(closeTools, 180);
  };
  useEffect(() => {
    if (!tools) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (focusMenu) tools.focus();
      closeTools();
    };
    document.addEventListener('keydown', escape);
    return () => {
      keepToolsOpen();
      document.removeEventListener('keydown', escape);
    };
  }, [tools, focusMenu]);
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const { mode, toggleTheme } = useThemeMode();

  // Determine current tab based on location
  const getCurrentTab = () => {
    const path = location.pathname;
    if (path.includes('/summary')) return '/summary';
    if (path.includes('/spending')) return '/spending';
    if (path.includes('/categories')) return '/categories';
    if (path.includes('/networth')) return '/networth';
    if (path === '/planning' || path === '/hsa') return 'tools';
    if (path.includes('/real-estate')) return '/real-estate';
    return '/summary';
  };

  const handleMenuOpen = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/handler/sign-in');
    handleMenuClose();
  };

  const handleProfile = () => {
    navigate('/handler/account-settings');
    handleMenuClose();
  };

  // Get the user's profile image and display name (Hexclave properties)
  const profileImageUrl = user?.profileImageUrl || undefined;
  const displayName = user?.displayName || user?.primaryEmail || 'User';

  return (
    <AppBar position="static" className="header" elevation={1}>
      <Toolbar sx={{ justifyContent: 'space-between', minHeight: '64px !important', px: 2 }}>
        {/* Navigation Tabs */}
        <Box sx={{ flexGrow: 1, overflow: 'hidden' }}>
          <Tabs 
            value={getCurrentTab()} 
            variant="scrollable"
            scrollButtons="auto"
            textColor="inherit"
            indicatorColor="primary"
            sx={{
              '& .MuiTab-root': {
                color: 'text.primary',
                '&.Mui-selected': {
                  color: 'primary.main',
                  fontWeight: 600
                }
              }
            }}
          >
            <Tab label="Summary" value="/summary" component={Link} to="/summary" />
            <Tab label="Transactions" value="/spending" component={Link} to="/spending" />
            <Tab label="Categories" value="/categories" component={Link} to="/categories" />
            <Tab label="Net Worth" value="/networth" component={Link} to="/networth" />
            <Tab label="Real Estate" value="/real-estate" component={Link} to="/real-estate/dashboard" />
            <Tab label="Tools" value="tools" icon={<ExpandMore fontSize="small" />} iconPosition="end"
              aria-haspopup="menu" aria-expanded={Boolean(tools)} aria-controls={tools ? 'tools-menu' : undefined}
              onMouseEnter={event => {
                keepToolsOpen();
                setTools(event.currentTarget);
              }}
              onMouseLeave={leaveTools}
              onClick={event => {
                keepToolsOpen();
                setTools(event.currentTarget);
                setFocusMenu(event.detail === 0);
              }}
              onKeyDown={event => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  keepToolsOpen();
                  setTools(event.currentTarget);
                  setFocusMenu(true);
                }
              }}
            />
          </Tabs>
          <Popper open={!!tools} anchorEl={tools} placement="bottom-start" sx={{ zIndex: theme => theme.zIndex.modal }}>
            <ClickAwayListener onClickAway={event => {
              if (!tools?.contains(event.target as Node)) closeTools();
            }}>
              <Paper elevation={6} onMouseEnter={keepToolsOpen} onMouseLeave={leaveTools}>
                <MenuList id="tools-menu" autoFocusItem={focusMenu} onKeyDown={event => {
                  if (event.key === 'Tab') {
                    tools?.focus();
                    closeTools();
                  }
                }}>
                  <MenuItem component={Link} to="/planning" selected={location.pathname === '/planning'} onClick={closeTools}>
                    <ListItemIcon><Calculate fontSize="small" /></ListItemIcon>Planning
                  </MenuItem>
                  <MenuItem component={Link} to="/hsa" selected={location.pathname === '/hsa'} onClick={closeTools}>
                    <ListItemIcon><ReceiptLong fontSize="small" /></ListItemIcon>HSA Receipts
                  </MenuItem>
                </MenuList>
              </Paper>
            </ClickAwayListener>
          </Popper>
        </Box>

        {/* User Account Section */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0, ml: 2 }}>
          {user && (
            <>
              <Typography variant="body2" sx={{ display: { xs: 'none', sm: 'block' }, whiteSpace: 'nowrap' }}>
                {displayName}
              </Typography>
              <IconButton onClick={handleMenuOpen} sx={{ p: 0 }}>
                <Avatar 
                  alt={displayName}
                  src={profileImageUrl}
                  sx={{ width: 40, height: 40 }}
                />
              </IconButton>
              <Menu
                anchorEl={anchorEl}
                open={Boolean(anchorEl)}
                onClose={handleMenuClose}
                anchorOrigin={{
                  vertical: 'bottom',
                  horizontal: 'right',
                }}
                transformOrigin={{
                  vertical: 'top',
                  horizontal: 'right',
                }}
              >
                <MenuItem onClick={() => { toggleTheme(); handleMenuClose(); }}>
                  <ListItemIcon>
                    {mode === 'dark' ? <LightModeIcon fontSize="small" /> : <DarkModeIcon fontSize="small" />}
                  </ListItemIcon>
                  <ListItemText>{mode === 'dark' ? 'Light Mode' : 'Dark Mode'}</ListItemText>
                </MenuItem>
                <Divider />
                <MenuItem onClick={handleProfile}>
                  <ListItemIcon>
                    <SettingsIcon fontSize="small" />
                  </ListItemIcon>
                  <ListItemText>Account Settings</ListItemText>
                </MenuItem>
                <MenuItem onClick={handleSignOut}>
                  <ListItemIcon>
                    <LogoutIcon fontSize="small" />
                  </ListItemIcon>
                  <ListItemText>Sign Out</ListItemText>
                </MenuItem>
              </Menu>
            </>
          )}
          {!isAuthenticated && (
            <IconButton onClick={() => navigate('/handler/sign-in')} sx={{ p: 0 }}>
              <Avatar sx={{ width: 40, height: 40 }}>?</Avatar>
            </IconButton>
          )}
        </Box>
      </Toolbar>
    </AppBar>
  );
};

export default Header;
