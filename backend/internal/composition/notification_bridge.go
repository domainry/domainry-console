package composition

import (
	"context"

	"github.com/domainry/domainry-console/backend/internal/codeevents"
	"github.com/domainry/domainry-notification-sdk"
	"github.com/domainry/domainry-notification-sdk/modulehost"
)

type notificationFactoryBridge struct {
	delegate notificationsdk.Factory
	module   modulehost.Factory
	bridge   *codeevents.Bridge
}

func newNotificationFactoryBridge(delegate interface {
	notificationsdk.Factory
	modulehost.Factory
}, bridge *codeevents.Bridge) *notificationFactoryBridge {
	return &notificationFactoryBridge{delegate: delegate, module: delegate, bridge: bridge}
}

func (factory *notificationFactoryBridge) Open(ctx context.Context, application notificationsdk.ApplicationRef) (notificationsdk.Binding, error) {
	binding, err := factory.delegate.Open(ctx, application)
	return factory.bind(binding, err)
}

func (factory *notificationFactoryBridge) OpenModule(ctx context.Context, application notificationsdk.ApplicationRef, host modulehost.Host) (notificationsdk.Binding, error) {
	binding, err := factory.module.OpenModule(ctx, application, host)
	return factory.bind(binding, err)
}

func (factory *notificationFactoryBridge) bind(binding notificationsdk.Binding, err error) (notificationsdk.Binding, error) {
	if err != nil || binding == nil {
		return binding, err
	}
	if err := factory.bridge.Bind(binding.Publisher()); err != nil {
		_ = binding.Close(context.Background())
		return nil, err
	}
	return binding, nil
}

var _ notificationsdk.Factory = (*notificationFactoryBridge)(nil)
var _ modulehost.Factory = (*notificationFactoryBridge)(nil)
