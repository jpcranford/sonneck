package handlers

import "net/http"

// NewServer is newServer, for tests outside the package that need the
// Server behind New's handler (to wait for its background work).
var NewServer = newServer

// Handler is what New returns.
func (s *Server) Handler() http.Handler { return s.root }
